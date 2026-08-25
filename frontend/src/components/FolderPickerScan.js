import { useRef } from "react";
import { FolderOpen, FolderSearch, Download, MonitorCog, Apple, Images, Zap, Loader2 } from "lucide-react";
import { motion } from "framer-motion";

const PRESET_ICONS = { downloads: Download, windows_temp: MonitorCog, mac_cache: Apple, photo_duplicates: Images, app_booster: Zap };
const STEP_ORDER = ["scanning", "hashing", "ai", "ready"];

export default function FolderPickerScan({ t, scan, canFS, deepScan, setDeepScan, onPickFolder, onInputFiles, onPreset }) {
  const inputRef = useRef(null);

  if (scan.active) {
    const idx = STEP_ORDER.indexOf(scan.step);
    return (
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6" data-testid="scan-progress-section">
        <div className="flex items-center gap-3">
          <Loader2 className="animate-spin text-blue-500" size={22} />
          <div className="flex-1">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">{t.steps[scan.step]}</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" data-testid="scan-progress-bar">
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-blue-500 to-blue-400"
                animate={{ width: `${scan.progress}%` }}
                transition={{ duration: 0.4 }}
              />
            </div>
            <div className="mt-2 flex gap-3 text-[11px] text-slate-400">
              {STEP_ORDER.slice(0, 3).map((s, i) => (
                <span key={s} className={i <= idx ? "font-semibold text-blue-500" : ""}>{t.steps[s]}</span>
              ))}
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5" data-testid="folder-picker-section">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="flex-1">
          <button
            data-testid="start-scan-button"
            onClick={canFS ? onPickFolder : () => inputRef.current?.click()}
            className="group flex w-full items-center gap-4 rounded-xl border-2 border-dashed border-blue-400/40 bg-blue-500/5 p-5 text-start transition-colors hover:border-blue-500 hover:bg-blue-500/10"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 text-white shadow-lg shadow-blue-600/30 transition-transform group-hover:scale-105">
              <FolderOpen size={22} />
            </div>
            <div>
              <p className="font-bold text-slate-900 dark:text-white">{t.pickFolder}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.pickFolderDesc}</p>
            </div>
          </button>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
            {canFS && (
              <button
                data-testid="folder-input-fallback-button"
                onClick={() => inputRef.current?.click()}
                className="flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-blue-500 transition-colors"
              >
                <FolderSearch size={13} /> {t.inputFallback}
              </button>
            )}
            <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-500" title={t.deepScan.desc}>
              <input
                data-testid="deep-scan-toggle"
                type="checkbox"
                checked={deepScan}
                onChange={(e) => setDeepScan(e.target.checked)}
                className="h-3.5 w-3.5 accent-blue-600"
              />
              {t.deepScan.label}
            </label>
          </div>
          <input
            ref={inputRef}
            data-testid="folder-picker-input"
            type="file"
            webkitdirectory=""
            directory=""
            multiple
            className="hidden"
            onChange={onInputFiles}
          />
        </div>

        <div className="lg:w-[46%]">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {t.presetsTitle}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(t.presets).map(([key, label]) => {
              const Icon = PRESET_ICONS[key];
              return (
                <button
                  key={key}
                  data-testid={`preset-scan-button-${key}`}
                  onClick={() => onPreset(key)}
                  className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-300 transition-colors hover:border-blue-400 hover:bg-blue-500/5 hover:text-blue-500"
                >
                  <Icon size={16} className="shrink-0 text-blue-500" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
