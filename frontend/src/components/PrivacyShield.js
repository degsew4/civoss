import { useState } from "react";
import { Lock, ShieldCheck, EyeOff, ChevronDown } from "lucide-react";

export default function PrivacyShield({ t, privacyMode, setPrivacyMode }) {
  const [open, setOpen] = useState(false);
  return (
    <section
      className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 dark:bg-emerald-500/[0.07]"
      data-testid="privacy-shield-section"
    >
      <button
        data-testid="privacy-shield-toggle"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-3 p-4 text-start"
      >
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-lg shadow-emerald-500/30">
          <Lock size={18} />
        </div>
        <div className="flex-1">
          <p className="text-sm font-bold text-emerald-700 dark:text-emerald-400">{t.privacy.title}</p>
          <p className="text-xs text-slate-600 dark:text-slate-400">{t.privacy.subtitle}</p>
        </div>
        <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
          <ShieldCheck size={12} /> {t.privacy.badge}
        </span>
        <ChevronDown size={16} className={`text-emerald-500 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="border-t border-emerald-500/20 px-4 pb-4 pt-3">
          <ul className="space-y-1.5">
            {t.privacy.points.map((p, i) => (
              <li key={i} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
                <ShieldCheck size={14} className="mt-0.5 shrink-0 text-emerald-500" />
                {p}
              </li>
            ))}
          </ul>
          <label className="mt-3 flex cursor-pointer items-center gap-3 rounded-xl border border-emerald-500/20 bg-white/50 dark:bg-slate-900/50 p-3">
            <input
              data-testid="privacy-anonymize-toggle"
              type="checkbox"
              checked={privacyMode}
              onChange={(e) => setPrivacyMode(e.target.checked)}
              className="h-4 w-4 accent-emerald-500"
            />
            <div>
              <p className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                <EyeOff size={13} className="text-emerald-500" /> {t.privacy.anonymizeLabel}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{t.privacy.anonymizeDesc}</p>
            </div>
          </label>
        </div>
      )}
    </section>
  );
}
