import { ShieldCheck, ShieldAlert, ShieldX } from "lucide-react";

const STYLES = {
  safe: "bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400 border-emerald-500/30",
  caution: "bg-amber-500/10 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400 border-amber-500/30",
  protected: "bg-rose-500/10 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400 border-rose-500/30",
};
const ICONS = { safe: ShieldCheck, caution: ShieldAlert, protected: ShieldX };

export default function SafetyBadge({ safety, label, id }) {
  const Icon = ICONS[safety] || ShieldAlert;
  return (
    <span
      data-testid={`safety-score-badge-${id}`}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${STYLES[safety]}`}
    >
      <Icon size={12} />
      {label}
    </span>
  );
}
