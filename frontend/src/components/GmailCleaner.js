import { useState, useEffect, useMemo } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Mail, Trash2, ShieldCheck, Gauge, Loader2, Megaphone, AlertOctagon, Newspaper, Share2, Star } from "lucide-react";
import { formatBytes } from "../i18n";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const CAT_ICONS = { promotions: Megaphone, spam: AlertOctagon, newsletters: Newspaper, social: Share2, important: Star };
const CAT_COLORS = { promotions: "#EC4899", spam: "#EF4444", newsletters: "#3B82F6", social: "#8B5CF6", important: "#10B981" };

export default function GmailCleaner({ t }) {
  const [emails, setEmails] = useState(null);
  const [selectedCats, setSelectedCats] = useState(new Set(["promotions", "spam", "newsletters"]));
  const [cleanedSize, setCleanedSize] = useState(0);
  const tg = t.gmail;

  useEffect(() => {
    axios.get(`${API}/gmail/demo`).then(({ data }) => setEmails(data.emails)).catch(() => setEmails([]));
  }, []);

  const cats = useMemo(() => {
    const c = {};
    (emails || []).forEach((e) => {
      c[e.category] = c[e.category] || { count: 0, size: 0 };
      c[e.category].count++;
      c[e.category].size += e.size;
    });
    return c;
  }, [emails]);

  const totalSize = (emails || []).reduce((s, e) => s + e.size, 0);
  const junkSize = (emails || []).filter((e) => e.category !== "important").reduce((s, e) => s + e.size, 0);
  const speed = totalSize > 0 ? Math.round(100 - (junkSize / (totalSize + cleanedSize || 1)) * 70) : 100;

  const toggleCat = (cat) => {
    if (cat === "important") return;
    setSelectedCats((prev) => {
      const next = new Set(prev);
      next.has(cat) ? next.delete(cat) : next.add(cat);
      return next;
    });
  };

  const handleClean = () => {
    const toDelete = emails.filter((e) => selectedCats.has(e.category));
    if (!toDelete.length) return;
    const freed = toDelete.reduce((s, e) => s + e.size, 0);
    setEmails(emails.filter((e) => !selectedCats.has(e.category)));
    setCleanedSize((c) => c + freed);
    toast.success(tg.cleaned(toDelete.length, formatBytes(freed)));
  };

  if (emails === null) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-14 text-slate-400">
        <Loader2 className="animate-spin" size={18} /> <span className="text-sm">{tg.loading}</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4" data-testid="gmail-demo-banner">
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-amber-500 px-2.5 py-0.5 text-[11px] font-bold text-white">{tg.demoBadge}</span>
          <span className="text-xs font-bold text-amber-700 dark:text-amber-400">MOCKED</span>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-amber-800 dark:text-amber-300">{tg.demoNote}</p>
      </section>

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5" data-testid="gmail-cleaner-section">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-600 text-white shadow-lg shadow-rose-600/30">
            <Mail size={20} />
          </div>
          <div className="flex-1">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{tg.title}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{tg.selectHint}</p>
          </div>
          <div className="text-end">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <Gauge size={13} className="text-blue-500" /> {tg.speedTitle}
            </div>
            <p data-testid="inbox-speed-value" className={`font-mono text-2xl font-bold ${speed >= 80 ? "text-emerald-500" : speed >= 55 ? "text-amber-500" : "text-rose-500"}`}>{speed}%</p>
            <p className="text-[10px] text-slate-400">{tg.inboxSize}: {formatBytes(totalSize)}</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {["promotions", "spam", "newsletters", "social", "important"].map((cat) => {
            const Icon = CAT_ICONS[cat];
            const info = cats[cat] || { count: 0, size: 0 };
            const isProtected = cat === "important";
            const active = selectedCats.has(cat);
            return (
              <button
                key={cat}
                data-testid={`gmail-category-${cat}`}
                onClick={() => toggleCat(cat)}
                disabled={isProtected}
                className={`rounded-xl border-2 p-3 text-start transition-colors ${
                  isProtected ? "cursor-not-allowed border-emerald-500/30 bg-emerald-500/5"
                  : active ? "border-rose-500 bg-rose-500/5"
                  : "border-slate-200 dark:border-slate-700 hover:border-rose-300"
                }`}
              >
                <div className="flex items-center justify-between">
                  <Icon size={16} style={{ color: CAT_COLORS[cat] }} />
                  {isProtected ? (
                    <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-500"><ShieldCheck size={11} />{tg.protectedCat}</span>
                  ) : (
                    <input type="checkbox" readOnly checked={active} className="h-3.5 w-3.5 accent-rose-500" />
                  )}
                </div>
                <p className="mt-2 text-xs font-bold text-slate-800 dark:text-slate-200">{tg.categories[cat]}</p>
                <p className="font-mono text-lg font-bold" style={{ color: CAT_COLORS[cat] }}>{info.count}</p>
                <p className="text-[10px] text-slate-400">{formatBytes(info.size)}</p>
              </button>
            );
          })}
        </div>

        <button
          data-testid="gmail-clean-button"
          onClick={handleClean}
          disabled={![...selectedCats].some((c) => cats[c]?.count)}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 py-2.5 text-sm font-semibold text-white shadow-lg shadow-rose-600/30 transition-colors hover:bg-rose-700 disabled:opacity-50"
        >
          <Trash2 size={15} /> {tg.cleanBtn}
        </button>
      </section>

      <section className="max-h-[420px] overflow-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900" data-testid="gmail-email-list">
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {emails.slice(0, 40).map((e) => (
            <li key={e.id} className="flex items-center gap-3 px-4 py-2.5 text-xs" data-testid={`gmail-email-row-${e.id}`}>
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: CAT_COLORS[e.category] }} />
              <span className="w-32 shrink-0 truncate font-semibold text-slate-700 dark:text-slate-300">{e.sender}</span>
              <span className="flex-1 truncate text-slate-500 dark:text-slate-400">{e.subject}</span>
              <span className="rounded-full px-2 py-0.5 text-[10px] font-medium" style={{ background: `${CAT_COLORS[e.category]}18`, color: CAT_COLORS[e.category] }}>
                {tg.categories[e.category]}
              </span>
              <span className="w-16 shrink-0 text-end font-mono text-slate-400">{formatBytes(e.size)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
