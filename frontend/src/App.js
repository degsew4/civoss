import { useState, useRef, useMemo, useEffect, useCallback } from "react";
import axios from "axios";
import { Toaster, toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { Trash2, FolderSearch, BellRing, X, HardDrive, Images, Mail } from "lucide-react";
import HeaderNav from "./components/HeaderNav";
import StorageHero from "./components/StorageHero";
import FolderPickerScan from "./components/FolderPickerScan";
import AnalysisTable from "./components/AnalysisTable";
import FileDetailsDrawer from "./components/FileDetailsDrawer";
import DeleteConfirmationModal from "./components/DeleteConfirmationModal";
import PrivacyShield from "./components/PrivacyShield";
import AppBooster from "./components/AppBooster";
import ScanHistory from "./components/ScanHistory";
import TrashPanel from "./components/TrashPanel";
import PhotoOrganizer from "./components/PhotoOrganizer";
import GmailCleaner from "./components/GmailCleaner";
import printPdfReport from "./reportPdf";
import { T, formatBytes } from "./i18n";
import "./App.css";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const SKIP_DIRS = new Set(["node_modules", ".git", "system32", "$recycle.bin", "windows", "cleaniq_trash"]);
const MAX_FILES = 2000;

const ext = (name) => {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(i).toLowerCase() : "";
};

async function hashSlice(file, deep) {
  const blob = deep ? file : file.slice(0, 262144);
  const buf = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("") + "_" + file.size;
}

async function addHashes(items, onProgress, deep) {
  const bySize = {};
  items.forEach((it) => { if (it.size > 0) (bySize[it.size] = bySize[it.size] || []).push(it); });
  const candidates = Object.values(bySize).filter((g) => g.length > 1).flat();
  let done = 0;
  for (const it of candidates) {
    if (it._file) {
      try { it.hash = await hashSlice(it._file, deep); } catch {}
    }
    done++;
    if (done % 5 === 0) onProgress(done / candidates.length);
  }
}

export default function App() {
  const [lang, setLang] = useState("he");
  const [dark, setDark] = useState(true);
  const [view, setView] = useState("files");
  const [files, setFiles] = useState([]);
  const [apps, setApps] = useState([]);
  const [aiVerified, setAiVerified] = useState(false);
  const [privacyMode, setPrivacyMode] = useState(true);
  const [deepScan, setDeepScan] = useState(false);
  const [history, setHistory] = useState([]);
  const [scan, setScan] = useState({ active: false, step: "scanning", progress: 0 });
  const [selected, setSelected] = useState(new Set());
  const [drawerFile, setDrawerFile] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [source, setSource] = useState(null);
  const [cleanedBytes, setCleanedBytes] = useState(0);
  const [trashFiles, setTrashFiles] = useState([]);
  const [reminderWeeks, setReminderWeeksState] = useState(() => Number(localStorage.getItem("cleaniq_reminder_weeks")) || 2);
  const [reminderDismissed, setReminderDismissed] = useState(false);
  const fsHandles = useRef(new Map());
  const rootHandle = useRef(null);
  const t = T[lang];
  const canFS = typeof window !== "undefined" && "showDirectoryPicker" in window;

  useEffect(() => {
    document.documentElement.dir = lang === "he" ? "rtl" : "ltr";
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  const loadHistory = useCallback(async () => {
    try {
      const { data } = await axios.get(`${API}/scans`);
      setHistory(data.scans);
    } catch {}
  }, []);

  useEffect(() => { loadHistory(); }, [loadHistory]);

  const stats = useMemo(() => {
    const byCat = {};
    let totalSize = 0, reclaimable = 0, safeCount = 0, cautionCount = 0;
    files.forEach((f) => {
      totalSize += f.size;
      byCat[f.category] = (byCat[f.category] || 0) + f.size;
      if (f.safety === "safe") { reclaimable += f.size; safeCount++; }
      if (f.safety === "caution") cautionCount++;
    });
    return { totalFiles: files.length, totalSize, reclaimable, safeCount, cautionCount, byCat };
  }, [files]);

  const setReminderWeeks = (w) => {
    localStorage.setItem("cleaniq_reminder_weeks", String(w));
    setReminderWeeksState(w);
  };
  const lastScanTs = Number(localStorage.getItem("cleaniq_last_scan")) || 0;
  const overdueDays = lastScanTs ? Math.floor((Date.now() - lastScanTs) / 86400000) : 0;
  const showReminder = !reminderDismissed && lastScanTs > 0 && overdueDays >= reminderWeeks * 7 && files.length === 0;

  const score = useMemo(() => {
    const total = stats.totalSize || 1;
    const junkPct = stats.reclaimable / total;
    const s = 100 - Math.min(55, junkPct * 160) - Math.min(15, stats.cautionCount * 1.5);
    return Math.max(15, Math.round(s));
  }, [stats]);

  const loadTrash = useCallback(async () => {
    if (!rootHandle.current) return;
    try {
      const td = await rootHandle.current.getDirectoryHandle("CleanIQ_Trash");
      const items = [];
      for await (const e of td.values()) {
        if (e.kind === "file") {
          const f = await e.getFile();
          items.push({ name: e.name, size: f.size });
        }
      }
      setTrashFiles(items);
    } catch {
      setTrashFiles([]);
    }
  }, []);

  const handleRestore = async (name) => {
    try {
      const td = await rootHandle.current.getDirectoryHandle("CleanIQ_Trash");
      const fh = await td.getFileHandle(name);
      const file = await fh.getFile();
      const original = name.replace(/^\d+_/, "");
      const dest = await rootHandle.current.getFileHandle(original, { create: true });
      const w = await dest.createWritable();
      await w.write(file);
      await w.close();
      await td.removeEntry(name);
      loadTrash();
      toast.success(t.toasts.restored(original));
    } catch {
      toast.error(t.toasts.deleteFailed);
    }
  };

  const handlePdf = () => {
    if (!printPdfReport({ t, lang, stats, score, cleanedBytes, files })) toast.error(t.toasts.popupBlocked);
  };

  const applyResult = (data, src) => {
    setFiles(data.files);
    setApps(data.apps || []);
    setAiVerified(data.ai_verified);
    setSelected(new Set());
    setSource(src);
    setScan({ active: false, step: "ready", progress: 100 });
    localStorage.setItem("cleaniq_last_scan", String(Date.now()));
    loadHistory();
  };

  const analyze = async (items, src) => {
    setScan({ active: true, step: "ai", progress: 70 });
    const payload = items.map(({ _file, _dir, ...rest }) => rest);
    const { data } = await axios.post(`${API}/analyze`, { files: payload, source: src, language: lang, privacy_mode: privacyMode }, { timeout: 150000 });
    applyResult(data, src);
  };

  const collectFS = async (dirHandle, base, out) => {
    for await (const entry of dirHandle.values()) {
      if (out.length >= MAX_FILES) return;
      const p = base ? `${base}/${entry.name}` : entry.name;
      try {
        if (entry.kind === "directory") {
          if (SKIP_DIRS.has(entry.name.toLowerCase())) continue;
          await collectFS(entry, p, out);
        } else {
          const f = await entry.getFile();
          fsHandles.current.set(p, { dir: dirHandle, name: entry.name });
          out.push({ name: entry.name, path: p, size: f.size, modified: new Date(f.lastModified).toISOString(), extension: ext(entry.name), _file: f });
        }
      } catch {}
    }
  };

  const handlePickFolder = async () => {
    try {
      const dirHandle = await window.showDirectoryPicker({ mode: "readwrite" });
      rootHandle.current = dirHandle;
      setScan({ active: true, step: "scanning", progress: 15 });
      fsHandles.current = new Map();
      const items = [];
      await collectFS(dirHandle, dirHandle.name, items);
      setScan({ active: true, step: "hashing", progress: 40 });
      await addHashes(items, (p) => setScan({ active: true, step: "hashing", progress: 40 + p * 25 }), deepScan);
      await analyze(items, "fs");
      loadTrash();
    } catch (e) {
      setScan({ active: false, step: "ready", progress: 0 });
      if (e.name !== "AbortError") toast.error(t.toasts.scanFailed);
    }
  };

  const handleInputFiles = async (e) => {
    const list = [...e.target.files].slice(0, MAX_FILES);
    e.target.value = "";
    if (!list.length) return;
    try {
      setScan({ active: true, step: "scanning", progress: 20 });
      const items = list.map((f) => ({
        name: f.name,
        path: f.webkitRelativePath || f.name,
        size: f.size,
        modified: new Date(f.lastModified).toISOString(),
        extension: ext(f.name),
        _file: f,
      }));
      setScan({ active: true, step: "hashing", progress: 40 });
      await addHashes(items, (p) => setScan({ active: true, step: "hashing", progress: 40 + p * 25 }), deepScan);
      await analyze(items, "input");
    } catch {
      setScan({ active: false, step: "ready", progress: 0 });
      toast.error(t.toasts.scanFailed);
    }
  };

  const handlePreset = async (preset) => {
    try {
      setScan({ active: true, step: "scanning", progress: 30 });
      setTimeout(() => setScan((s) => (s.active ? { ...s, step: "ai", progress: 65 } : s)), 700);
      const { data } = await axios.post(`${API}/scan-preset`, { preset, language: lang }, { timeout: 150000 });
      applyResult(data, `preset:${preset}`);
    } catch {
      setScan({ active: false, step: "ready", progress: 0 });
      toast.error(t.toasts.scanFailed);
    }
  };

  const toggleSelect = (id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleSelectAllSafe = (ids, currentlyAll) => {
    setSelected((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (currentlyAll ? next.delete(id) : next.add(id)));
      return next;
    });
  };

  const handleBoost = (fileIds, deselect) => {
    setSelected((prev) => {
      const next = new Set(prev);
      fileIds.forEach((id) => (deselect ? next.delete(id) : next.add(id)));
      return next;
    });
  };

  const selectedFiles = files.filter((f) => selected.has(f.id));
  const selectedSize = selectedFiles.reduce((s, f) => s + f.size, 0);
  const selectedCaution = selectedFiles.filter((f) => f.safety === "caution").length;
  const isReal = source === "fs";

  const handleExport = () => {
    const esc = (v) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = [t.csvHeaders.map(esc).join(",")];
    files.forEach((f) => {
      rows.push([f.name, f.path, f.size, f.modified, t.categories[f.category] || f.category,
        t.badges[f.safety], f.recommended ? "✓" : "", lang === "he" ? f.reason_he : f.reason_en].map(esc).join(","));
    });
    const blob = new Blob(["\uFEFF" + rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `cleaniq-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast.success(t.toasts.exported);
  };

  const handleDelete = async (mode) => {
    setDeleting(true);
    let failed = 0;
    if (isReal) {
      let trashDir = null;
      if (mode === "trash") {
        try { trashDir = await rootHandle.current.getDirectoryHandle("CleanIQ_Trash", { create: true }); } catch { failed = selectedFiles.length; }
      }
      if (failed === 0) {
        for (const f of selectedFiles) {
          const h = fsHandles.current.get(f.path);
          try {
            if (!h) { failed++; continue; }
            if (mode === "trash") {
              const srcHandle = await h.dir.getFileHandle(h.name);
              const srcFile = await srcHandle.getFile();
              const dest = await trashDir.getFileHandle(`${Date.now()}_${h.name}`, { create: true });
              const w = await dest.createWritable();
              await w.write(srcFile);
              await w.close();
            }
            await h.dir.removeEntry(h.name);
          } catch { failed++; }
        }
      }
    }
    const deletedIds = new Set(selectedFiles.map((f) => f.id));
    const deletedSize = selectedSize;
    const deletedCount = selectedFiles.length - failed;
    setFiles((prev) => prev.filter((f) => !deletedIds.has(f.id)));
    setSelected(new Set());
    setDeleting(false);
    setModalOpen(false);
    if (deletedCount > 0) setCleanedBytes((c) => c + deletedSize);
    if (isReal && mode === "trash") loadTrash();
    if (failed > 0) {
      toast.error(t.toasts.deleteFailed);
    } else if (isReal && mode === "trash") {
      toast.success(t.toasts.trashed(deletedCount, formatBytes(deletedSize)));
    } else if (isReal) {
      toast.success(t.toasts.deleted(deletedCount, formatBytes(deletedSize)));
    } else {
      toast.success(t.toasts.deletedSim(deletedCount, formatBytes(deletedSize)));
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#090D16] dark:text-white transition-colors">
      <Toaster position="top-center" richColors dir={lang === "he" ? "rtl" : "ltr"} />
      <HeaderNav t={t} lang={lang} setLang={setLang} dark={dark} setDark={setDark} />

      <main className="mx-auto max-w-7xl space-y-4 px-4 py-5 pb-28 sm:px-6">
        <PrivacyShield t={t} privacyMode={privacyMode} setPrivacyMode={setPrivacyMode} />

        <div className="flex w-fit gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1" data-testid="main-nav-tabs">
          {[["files", HardDrive], ["photos", Images], ["gmail", Mail]].map(([v, Icon]) => (
            <button
              key={v}
              data-testid={`nav-tab-${v}`}
              onClick={() => setView(v)}
              className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                view === v
                  ? "bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              }`}
            >
              <Icon size={15} /> {t.nav[v]}
            </button>
          ))}
        </div>

        {view === "photos" && <PhotoOrganizer t={t} />}
        {view === "gmail" && <GmailCleaner t={t} />}

        {view === "files" && (
          <>
        <AnimatePresence>
          {showReminder && (
            <motion.div
              data-testid="reminder-banner"
              className="flex items-center gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4"
              initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            >
              <BellRing size={18} className="shrink-0 text-amber-500" />
              <p className="flex-1 text-sm font-medium text-amber-700 dark:text-amber-400">{t.reminder.overdue(overdueDays)}</p>
              <button
                data-testid="reminder-dismiss-button"
                onClick={() => setReminderDismissed(true)}
                className="rounded-lg p-1.5 text-amber-500 hover:bg-amber-500/15"
              >
                <X size={15} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        <FolderPickerScan
          t={t}
          scan={scan}
          canFS={canFS}
          deepScan={deepScan}
          setDeepScan={setDeepScan}
          onPickFolder={handlePickFolder}
          onInputFiles={handleInputFiles}
          onPreset={handlePreset}
        />

        {files.length > 0 ? (
          <>
            <StorageHero t={t} stats={stats} aiVerified={aiVerified} score={score} cleanedBytes={cleanedBytes} onPdf={handlePdf} />
            <AppBooster t={t} apps={apps} files={files} selected={selected} onBoost={handleBoost} />
            {isReal && <TrashPanel t={t} trashFiles={trashFiles} onRestore={handleRestore} />}
            <AnalysisTable
              t={t}
              lang={lang}
              files={files}
              selected={selected}
              toggleSelect={toggleSelect}
              toggleSelectAllSafe={toggleSelectAllSafe}
              openDetails={setDrawerFile}
              onExport={handleExport}
            />
            <p className="text-center text-xs text-slate-400 dark:text-slate-500">{t.footer}</p>
          </>
        ) : (
          !scan.active && (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 py-16 text-slate-400" data-testid="empty-state">
              <FolderSearch size={40} strokeWidth={1.2} />
              <p className="text-sm">{t.empty}</p>
            </div>
          )
        )}

        <ScanHistory t={t} lang={lang} history={history} reminderWeeks={reminderWeeks} setReminderWeeks={setReminderWeeks} />
          </>
        )}
      </main>

      <AnimatePresence>
        {selected.size > 0 && (
          <motion.div
            data-testid="bulk-action-bar"
            className="fixed bottom-4 inset-x-0 z-40 mx-auto flex w-[94%] max-w-2xl items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 p-3 shadow-2xl backdrop-blur-xl"
            initial={{ y: 90, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 90, opacity: 0 }}
          >
            <div className="flex-1">
              <p className="text-sm font-bold" data-testid="selected-count-label">{t.selectedCount(selected.size)}</p>
              <p className="font-mono text-xs text-emerald-500">{formatBytes(selectedSize)}</p>
            </div>
            <button
              data-testid="clear-selection-button"
              onClick={() => setSelected(new Set())}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {t.clearSelection}
            </button>
            <button
              data-testid="bulk-delete-button"
              onClick={() => setModalOpen(true)}
              className="flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-rose-600/30 transition-colors hover:bg-rose-700"
            >
              <Trash2 size={15} /> {t.deleteSelected}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <FileDetailsDrawer t={t} lang={lang} file={drawerFile} allFiles={files} onClose={() => setDrawerFile(null)} />
      <DeleteConfirmationModal
        t={t}
        open={modalOpen}
        isReal={isReal}
        count={selected.size}
        size={selectedSize}
        cautionCount={selectedCaution}
        deleting={deleting}
        onConfirm={handleDelete}
        onCancel={() => setModalOpen(false)}
      />
    </div>
  );
}
