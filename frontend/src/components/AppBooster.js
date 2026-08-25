import { Zap, Sparkles } from "lucide-react";
import { formatBytes } from "../i18n";

const IMPACT_STYLES = {
  high: "bg-rose-500/10 text-rose-500 border-rose-500/30",
  medium: "bg-amber-500/10 text-amber-500 border-amber-500/30",
  low: "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
};

export default function AppBooster({ t, apps, files, selected, onBoost }) {
  if (!apps?.length) return null;
  const liveApps = apps
    .map((a) => {
      const ids = a.file_ids.filter((id) => files.some((f) => f.id === id));
      return { ...a, file_ids: ids, allSelected: ids.length > 0 && ids.every((id) => selected.has(id)) };
    })
    .filter((a) => a.file_ids.length > 0);
  if (!liveApps.length) return null;

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5" data-testid="app-booster-section">
      <div className="flex items-center gap-2">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-500">
          <Zap size={18} />
        </div>
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">{t.boost.title}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.boost.desc}</p>
        </div>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {liveApps.map((a) => (
          <div
            key={a.app}
            data-testid={`boost-app-card-${a.app.replace(/\s+/g, "-").toLowerCase()}`}
            className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 transition-colors hover:border-amber-400/60"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-bold text-slate-800 dark:text-slate-200">{a.app}</p>
              <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${IMPACT_STYLES[a.impact]}`}>
                {t.boost.impact[a.impact]}
              </span>
            </div>
            <p className="mt-1 font-mono text-lg font-bold text-amber-500">{formatBytes(a.size)}</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {a.file_ids.length} {t.boost.filesLabel} · {t.boost.tips[a.impact]}
            </p>
            <button
              data-testid={`boost-clean-button-${a.app.replace(/\s+/g, "-").toLowerCase()}`}
              onClick={() => onBoost(a.file_ids, a.allSelected)}
              className={`mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                a.allSelected
                  ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                  : "bg-amber-500 text-white hover:bg-amber-600"
              }`}
            >
              <Sparkles size={13} />
              {a.allSelected ? t.boost.selectedBtn : t.boost.cleanBtn}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
