import { useState, useRef, useMemo, useEffect } from "react";
import axios from "axios";
import { Toaster, toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { Trash2, FolderSearch } from "lucide-react";
import HeaderNav from "./components/HeaderNav";
import StorageHero from "./components/StorageHero";
import FolderPickerScan from "./components/FolderPickerScan";
import AnalysisTable from "./components/AnalysisTable";
import FileDetailsDrawer from "./components/FileDetailsDrawer";
import DeleteConfirmationModal from "./components/DeleteConfirmationModal";
import { T, formatBytes } from "./i18n";
import "./App.css";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const SKIP_DIRS = new Set(["node_modules", ".git", "system32", "$recycle.bin", "windows"]);
const MAX_FILES = 2000;

const ext = (name) => {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(i).toLowerCase() : "";
};

async function hashSlice(file) {
  const buf = await file.slice(0, 262144).arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("") + "_" + file.size;
}

async function addHashes(items, onProgress) {
  const bySize = {};
  items.forEach((it) => { if (it.size > 0) (bySize[it.size] = bySize[it.size] || []).push(it); });
  const candidates = Object.values(bySize).filter((g) => g.length > 1).flat();
  let done = 0;
  for (const it of candidates) {
    if (it._file) {
      try { it.hash = await hashSlice(it._file); } catch {}
    }
    done++;
    if (done % 10 === 0) onProgress(done / candidates.length);
  }
}

export default function App() {
  const [lang, setLang] = useState("he");
  const [dark, setDark] = useState(true);
  const [files, setFiles] = useState([]);
  const [aiVerified, setAiVerified] = useState(false);
  const [scan, setScan] = useState({ active: false, step: "scanning", progress: 0 });
  const [selected, setSelected] = useState(new Set());
  const [drawerFile, setDrawerFile] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [source, setSource] = useState(null);
  const fsHandles = useRef(new Map());
  const t = T[lang];
  const canFS = typeof window !== "undefined" && "showDirectoryPicker" in window;

  useEffect(() => {
    document.documentElement.dir = lang === "he" ? "rtl" : "ltr";
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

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

  const analyze = async (items, src) => {
    setScan({ active: true, step: "ai", progress: 70 });
    const payload = items.map(({ _file, _dir, ...rest }) => rest);
    const { data } = await axios.post(`${API}/analyze`, { files: payload, source: src, language: lang });
    setFiles(data.files);
    setAiVerified(data.ai_verified);
    setSelected(new Set());
    setSource(src);
    setScan({ active: false, step: "ready", progress: 100 });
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
      setScan({ active: true, step: "scanning", progress: 15 });
      fsHandles.current = new Map();
      const items = [];
      await collectFS(dirHandle, dirHandle.name, items);
      setScan({ active: true, step: "hashing", progress: 40 });
      await addHashes(items, (p) => setScan({ active: true, step: "hashing", progress: 40 + p * 25 }));
      await analyze(items, "fs");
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
      await addHashes(items, (p) => setScan({ active: true, step: "hashing", progress: 40 + p * 25 }));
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
      const { data } = await axios.post(`${API}/scan-preset`, { preset, language: lang });
      setFiles(data.files);
      setAiVerified(data.ai_verified);
      setSelected(new Set());
      setSource(`preset:${preset}`);
      setScan({ active: false, step: "ready", progress: 100 });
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

  const selectedFiles = files.filter((f) => selected.has(f.id));
  const selectedSize = selectedFiles.reduce((s, f) => s + f.size, 0);
  const selectedCaution = selectedFiles.filter((f) => f.safety === "caution").length;
  const isReal = source === "fs";

  const handleDelete = async () => {
    setDeleting(true);
    let failed = 0;
    if (isReal) {
      for (const f of selectedFiles) {
        const h = fsHandles.current.get(f.path);
        try {
          if (h) await h.dir.removeEntry(h.name);
          else failed++;
        } catch { failed++; }
      }
    }
    const deletedIds = new Set(selectedFiles.map((f) => f.id));
    const deletedSize = selectedSize;
    const deletedCount = selectedFiles.length - failed;
    setFiles((prev) => prev.filter((f) => !deletedIds.has(f.id)));
    setSelected(new Set());
    setDeleting(false);
    setModalOpen(false);
    if (failed > 0) {
      toast.error(t.toasts.deleteFailed);
    } else {
      const msg = isReal ? t.toasts.deleted(deletedCount, formatBytes(deletedSize)) : t.toasts.deletedSim(deletedCount, formatBytes(deletedSize));
      toast.success(msg);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#090D16] dark:text-white transition-colors">
      <Toaster position="top-center" richColors dir={lang === "he" ? "rtl" : "ltr"} />
      <HeaderNav t={t} lang={lang} setLang={setLang} dark={dark} setDark={setDark} />

      <main className="mx-auto max-w-7xl space-y-4 px-4 py-5 pb-28 sm:px-6">
        <FolderPickerScan
          t={t}
          scan={scan}
          canFS={canFS}
          onPickFolder={handlePickFolder}
          onInputFiles={handleInputFiles}
          onPreset={handlePreset}
        />

        {files.length > 0 ? (
          <>
            <StorageHero t={t} stats={stats} aiVerified={aiVerified} />
            <AnalysisTable
              t={t}
              lang={lang}
              files={files}
              selected={selected}
              toggleSelect={toggleSelect}
              toggleSelectAllSafe={toggleSelectAllSafe}
              openDetails={setDrawerFile}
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
