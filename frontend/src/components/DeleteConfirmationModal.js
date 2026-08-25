import { motion, AnimatePresence } from "framer-motion";
import { AlertTriangle, Trash2, Loader2, Archive } from "lucide-react";
import { formatBytes } from "../i18n";

export default function DeleteConfirmationModal({ t, open, isReal, count, size, cautionCount, deleting, onConfirm, onCancel }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        >
          <motion.div
            data-testid="delete-confirmation-modal"
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl"
            initial={{ scale: 0.92, y: 12 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.92, y: 12 }}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-500/10 text-rose-500">
                <Trash2 size={20} />
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">{t.modal.title}</h3>
            </div>

            <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">{t.modal.warning}</p>

            <div className={`mt-3 flex items-start gap-2 rounded-lg border p-2.5 text-xs font-medium ${
              isReal ? "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                     : "border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400"
            }`}>
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              {isReal ? t.modal.real : t.modal.simulated}
            </div>

            {isReal && (
              <div className="mt-2 flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <Archive size={14} className="mt-0.5 shrink-0" />
                {t.modal.trashNote}
              </div>
            )}

            {cautionCount > 0 && (
              <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs font-medium text-amber-600 dark:text-amber-400">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                {t.modal.cautionWarning(cautionCount)}
              </div>
            )}

            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-3 text-center">
                <p className="text-xs text-slate-500 dark:text-slate-400">{t.modal.filesLabel}</p>
                <p className="font-mono text-xl font-bold text-slate-900 dark:text-white">{count}</p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-3 text-center">
                <p className="text-xs text-slate-500 dark:text-slate-400">{t.modal.spaceLabel}</p>
                <p className="font-mono text-xl font-bold text-emerald-500">{formatBytes(size)}</p>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2">
              {isReal && (
                <button
                  data-testid="confirm-trash-button"
                  onClick={() => onConfirm("trash")}
                  disabled={deleting}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
                >
                  {deleting ? <Loader2 size={15} className="animate-spin" /> : <Archive size={15} />}
                  {t.modal.trashBtn}
                </button>
              )}
              <div className="flex gap-2">
                <button
                  data-testid="cancel-delete-button"
                  onClick={onCancel}
                  disabled={deleting}
                  className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-300 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {t.modal.cancel}
                </button>
                <button
                  data-testid="confirm-delete-button"
                  onClick={() => onConfirm("delete")}
                  disabled={deleting}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rose-700 disabled:opacity-60"
                >
                  {deleting ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
                  {t.modal.confirm}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
