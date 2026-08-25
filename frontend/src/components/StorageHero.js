import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import { Sparkles, Files, ShieldCheck, ShieldAlert } from "lucide-react";
import { formatBytes, CATEGORY_COLORS } from "../i18n";

export default function StorageHero({ t, stats, aiVerified }) {
  const chartData = Object.entries(stats.byCat)
    .filter(([, v]) => v > 0)
    .map(([k, v]) => ({ name: t.categories[k] || k, value: v, key: k }));

  return (
    <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="storage-hero">
      <div className="col-span-2 rounded-2xl border border-blue-500/20 bg-gradient-to-br from-blue-600 to-blue-800 p-5 text-white shadow-xl shadow-blue-600/20">
        <div className="flex items-center gap-2 text-blue-100 text-xs font-semibold uppercase tracking-wider">
          <Sparkles size={14} /> {t.stats.reclaimable}
          <span className={`ms-auto rounded-full px-2 py-0.5 text-[10px] font-bold ${aiVerified ? "bg-emerald-400/20 text-emerald-200" : "bg-white/10 text-blue-100"}`}>
            {aiVerified ? t.stats.aiVerified : t.stats.rulesOnly}
          </span>
        </div>
        <p data-testid="reclaimable-space-value" className="mt-2 font-mono text-4xl font-bold sm:text-5xl">
          {formatBytes(stats.reclaimable)}
        </p>
        <p className="mt-1 text-sm text-blue-100">
          {t.stats.totalScanned}: {stats.totalFiles.toLocaleString()} · {t.stats.totalSize}: {formatBytes(stats.totalSize)}
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <ShieldCheck size={14} className="text-emerald-500" /> {t.stats.safeFiles}
        </div>
        <p data-testid="safe-files-count" className="mt-2 font-mono text-3xl font-bold text-emerald-500">{stats.safeCount}</p>
        <div className="mt-2 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <ShieldAlert size={13} className="text-amber-500" /> {t.stats.cautionFiles}: {stats.cautionCount}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <Files size={14} /> {t.stats.breakdown}
        </div>
        {chartData.length > 0 ? (
          <div className="mt-1 flex items-center gap-2">
            <div className="h-24 w-24 shrink-0">
              <ResponsiveContainer width={96} height={96}>
                <PieChart>
                  <Pie data={chartData} dataKey="value" innerRadius={26} outerRadius={44} strokeWidth={0}>
                    {chartData.map((d) => <Cell key={d.key} fill={CATEGORY_COLORS[d.key]} />)}
                  </Pie>
                  <Tooltip formatter={(v) => formatBytes(v)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ul className="min-w-0 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
              {chartData.slice(0, 4).map((d) => (
                <li key={d.key} className="flex items-center gap-1.5 truncate">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: CATEGORY_COLORS[d.key] }} />
                  {d.name} · {formatBytes(d.value)}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="mt-4 text-xs text-slate-400">—</p>
        )}
      </div>
    </section>
  );
}
