import { History, BellRing } from "lucide-react";
import { formatBytes } from "../i18n";

export default function ScanHistory({ t, lang, history, reminderWeeks, setReminderWeeks }) {
  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4" data-testid="scan-history-section">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <History size={14} /> {t.history.title}
        </div>
        <div className="ms-auto flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <BellRing size={13} className="text-amber-500" />
          <span className="font-medium">{t.reminder.title}:</span>
          <select
            data-testid="reminder-frequency-select"
            value={reminderWeeks}
            onChange={(e) => setReminderWeeks(Number(e.target.value))}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 outline-none focus:border-blue-400"
          >
            {[1, 2, 4].map((w) => (
              <option key={w} value={w} className="dark:bg-slate-900">{t.reminder.options[w]}</option>
            ))}
          </select>
        </div>
      </div>
      {history?.length ? (
        <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
          {history.slice(0, 6).map((s, i) => (
            <li key={s.id || i} className="flex items-center gap-3 py-2 text-xs" data-testid={`scan-history-row-${i}`}>
              <span className="w-32 shrink-0 font-mono text-slate-500 dark:text-slate-400">
                {new Date(s.created_at).toLocaleString(lang === "he" ? "he-IL" : "en-US", { dateStyle: "short", timeStyle: "short" })}
              </span>
              <span dir="ltr" className="flex-1 truncate font-mono text-slate-600 dark:text-slate-300">{s.source}</span>
              <span className="whitespace-nowrap text-slate-500 dark:text-slate-400">{s.total_files} {t.history.filesShort}</span>
              <span className="whitespace-nowrap font-mono font-semibold text-emerald-500">{formatBytes(s.reclaimable)} {t.history.reclaimedShort}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-xs text-slate-400">{t.history.empty}</p>
      )}
    </section>
  );
}
