import { useState, useMemo } from "react";
import { Search, Info, FileText, Copy, FileDown } from "lucide-react";
import SafetyBadge from "./SafetyBadge";
import { formatBytes, CATEGORY_COLORS } from "../i18n";

const TABS = ["all", "temp", "duplicate", "old", "large"];

export default function AnalysisTable({ t, lang, files, selected, toggleSelect, toggleSelectAllSafe, openDetails, onExport }) {
  const [tab, setTab] = useState("all");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    let list = tab === "all" ? files : files.filter((f) => f.category === tab);
    if (query) {
      const q = query.toLowerCase();
      list = list.filter((f) => f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q));
    }
    const order = { safe: 0, caution: 1, protected: 2 };
    return [...list].sort((a, b) => order[a.safety] - order[b.safety] || b.size - a.size);
  }, [files, tab, query]);

  const counts = useMemo(() => {
    const c = { all: files.length };
    TABS.slice(1).forEach((k) => (c[k] = files.filter((f) => f.category === k).length));
    return c;
  }, [files]);

  const visibleSafe = filtered.filter((f) => f.safety === "safe");
  const allSafeSelected = visibleSafe.length > 0 && visibleSafe.every((f) => selected.has(f.id));

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900" data-testid="analysis-table-section">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 p-3">
        <div className="flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5">
          {TABS.map((k) => (
            <button
              key={k}
              data-testid={`tab-filter-${k}`}
              onClick={() => setTab(k)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === k
                  ? "bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              }`}
            >
              {t.tabs[k]} <span className="opacity-60">({counts[k]})</span>
            </button>
          ))}
        </div>
        <div className="relative ms-auto">
          <Search size={14} className="absolute start-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            data-testid="file-search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.search}
            className="w-44 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent py-1.5 ps-8 pe-3 text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-blue-400 sm:w-56"
          />
        </div>
        <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
          <input
            data-testid="select-all-checkbox"
            type="checkbox"
            checked={allSafeSelected}
            onChange={() => toggleSelectAllSafe(visibleSafe.map((f) => f.id), allSafeSelected)}
            className="h-3.5 w-3.5 accent-blue-600"
          />
          {t.selectAllSafe}
        </label>
        <button
          data-testid="export-csv-button"
          onClick={onExport}
          className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 transition-colors hover:border-blue-400 hover:text-blue-500"
        >
          <FileDown size={13} /> {t.exportCsv}
        </button>
      </div>

      <div className="max-h-[520px] overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800/90 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 backdrop-blur">
            <tr>
              <th className="w-8 p-2"></th>
              <th className="p-2 text-start">{t.table.name}</th>
              <th className="hidden p-2 text-start md:table-cell">{t.table.path}</th>
              <th className="p-2 text-start">{t.table.size}</th>
              <th className="hidden p-2 text-start sm:table-cell">{t.table.category}</th>
              <th className="p-2 text-start">{t.table.safety}</th>
              <th className="w-10 p-2"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.slice(0, 400).map((f) => (
              <tr
                key={f.id}
                data-testid={`file-row-${f.id}`}
                className={`border-t border-slate-100 dark:border-slate-800/60 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                  selected.has(f.id) ? "bg-blue-500/5" : ""
                }`}
              >
                <td className="p-2 text-center">
                  <input
                    data-testid={`file-select-checkbox-${f.id}`}
                    type="checkbox"
                    disabled={f.safety === "protected"}
                    checked={selected.has(f.id)}
                    onChange={() => toggleSelect(f.id)}
                    className="h-3.5 w-3.5 accent-blue-600 disabled:opacity-30"
                  />
                </td>
                <td className="max-w-[180px] p-2">
                  <div className="flex items-center gap-1.5">
                    {f.dup_group ? <Copy size={13} className="shrink-0 text-violet-500" /> : <FileText size={13} className="shrink-0 text-slate-400" />}
                    <span className="truncate font-medium text-slate-800 dark:text-slate-200" title={f.name}>{f.name}</span>
                  </div>
                </td>
                <td className="hidden max-w-[220px] p-2 md:table-cell">
                  <span dir="ltr" className="block truncate font-mono text-xs text-slate-500 dark:text-slate-400" title={f.path}>{f.path}</span>
                </td>
                <td className="whitespace-nowrap p-2 font-mono text-xs text-slate-600 dark:text-slate-300">{formatBytes(f.size)}</td>
                <td className="hidden p-2 sm:table-cell">
                  <span
                    className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
                    style={{ background: `${CATEGORY_COLORS[f.category]}18`, color: CATEGORY_COLORS[f.category] }}
                  >
                    {t.categories[f.category] || f.category}
                  </span>
                </td>
                <td className="p-2">
                  <SafetyBadge safety={f.safety} label={t.badges[f.safety]} id={f.id} />
                </td>
                <td className="p-2">
                  <button
                    data-testid={`file-details-trigger-${f.id}`}
                    onClick={() => openDetails(f)}
                    className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-blue-500/10 hover:text-blue-500"
                  >
                    <Info size={15} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && (
          <p className="p-8 text-center text-sm text-slate-400">{t.noResults}</p>
        )}
      </div>
    </section>
  );
}
