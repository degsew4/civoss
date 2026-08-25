import { ArchiveRestore, Archive } from "lucide-react";
import { formatBytes } from "../i18n";

export default function TrashPanel({ t, trashFiles, onRestore }) {
  if (!trashFiles.length) return null;
  return (
    <section className="rounded-2xl border border-emerald-500/25 bg-white dark:bg-slate-900 p-4" data-testid="trash-panel-section">
      <div className="flex items-center gap-2">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500">
          <Archive size={17} />
        </div>
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">{t.trash.title}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.trash.desc}</p>
        </div>
      </div>
      <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
        {trashFiles.map((f) => (
          <li key={f.name} className="flex items-center gap-3 py-2" data-testid={`trash-file-row-${f.name}`}>
            <span dir="ltr" className="flex-1 truncate font-mono text-xs text-slate-600 dark:text-slate-300">{f.name.replace(/^\d+_/, "")}</span>
            <span className="whitespace-nowrap font-mono text-xs text-slate-400">{formatBytes(f.size)}</span>
            <button
              data-testid={`trash-restore-button-${f.name}`}
              onClick={() => onRestore(f.name)}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
            >
              <ArchiveRestore size={13} /> {t.trash.restore}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
