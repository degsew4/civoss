import { motion, AnimatePresence } from "framer-motion";
import { X, Sparkles, Copy } from "lucide-react";
import SafetyBadge from "./SafetyBadge";
import { formatBytes } from "../i18n";

export default function FileDetailsDrawer({ t, lang, file, allFiles, onClose }) {
  const dupFiles = file?.dup_group ? allFiles.filter((f) => f.dup_group === file.dup_group) : [];
  const side = lang === "he" ? { x: "-100%" } : { x: "100%" };

  return (
    <AnimatePresence>
      {file && (
        <>
          <motion.div
            className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.aside
            data-testid="file-details-drawer"
            className="fixed top-0 z-50 h-full w-full max-w-md overflow-y-auto border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl start-0 border-e"
            initial={side} animate={{ x: 0 }} exit={side}
            transition={{ type: "tween", duration: 0.25 }}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">{t.drawer.title}</h3>
              <button data-testid="drawer-close-button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X size={18} />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <p className="break-all font-semibold text-slate-800 dark:text-slate-200">{file.name}</p>
                <p dir="ltr" className="mt-1 break-all font-mono text-xs text-slate-500">{file.path}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono">{formatBytes(file.size)}</span>
                  <span>·</span>
                  <span>{new Date(file.modified).toLocaleDateString(lang === "he" ? "he-IL" : "en-US")}</span>
                  <span>·</span>
                  <span>{t.categories[file.category] || file.category}</span>
                </div>
                <div className="mt-2"><SafetyBadge safety={file.safety} label={t.badges[file.safety]} id={`drawer-${file.id}`} /></div>
              </div>

              <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-3">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  <Sparkles size={13} /> {t.drawer.aiReason}
                  <span className="ms-auto rounded-full bg-blue-500/10 px-2 py-0.5 text-[10px] font-semibold">
                    {file.ai_verified ? t.drawer.aiBadge : t.drawer.ruleBadge}
                  </span>
                </div>
                <p data-testid="drawer-ai-reason" className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {lang === "he" ? file.reason_he : file.reason_en}
                </p>
              </div>

              {dupFiles.length > 1 && (
                <div className="rounded-xl border border-violet-500/20 bg-violet-500/5 p-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-violet-600 dark:text-violet-400">
                    <Copy size={13} /> {t.drawer.dupGroup} ({dupFiles.length})
                  </div>
                  <ul className="mt-2 space-y-1.5">
                    {dupFiles.map((d) => (
                      <li key={d.id} className={`rounded-lg border p-2 text-xs ${d.id === file.id ? "border-violet-400/50 bg-violet-500/10" : "border-slate-200 dark:border-slate-700"}`}>
                        <p dir="ltr" className="break-all font-mono text-slate-600 dark:text-slate-300">{d.path}</p>
                        <div className="mt-1 flex items-center gap-2">
                          <span className="font-mono text-slate-400">{formatBytes(d.size)}</span>
                          <SafetyBadge safety={d.safety} label={t.badges[d.safety]} id={`dup-${d.id}`} />
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
