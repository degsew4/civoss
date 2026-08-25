import { useState, useRef, useMemo } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Images, Users, Download, Loader2, Lock, Pencil, Star } from "lucide-react";
import { formatBytes } from "../i18n";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

export default function PhotoOrganizer({ t }) {
  const [photos, setPhotos] = useState([]);
  const [persons, setPersons] = useState([]);
  const [sessionId, setSessionId] = useState(null);
  const [facesEnabled, setFacesEnabled] = useState(true);
  const [busy, setBusy] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [deleteSet, setDeleteSet] = useState(new Set());
  const [filter, setFilter] = useState("all");
  const [personNames, setPersonNames] = useState({});
  const inputRef = useRef(null);
  const tp = t.photos;

  const handleFiles = async (e) => {
    const list = [...e.target.files].filter((f) => f.type.startsWith("image/")).slice(0, 60);
    e.target.value = "";
    if (!list.length) return;
    setBusy(true);
    try {
      const fd = new FormData();
      list.forEach((f) => fd.append("files", f));
      const { data } = await axios.post(`${API}/photos/analyze`, fd, { timeout: 300000 });
      setPhotos(data.photos);
      setPersons(data.persons);
      setSessionId(data.session_id);
      setFacesEnabled(data.faces_enabled);
      setDeleteSet(new Set(data.photos.filter((p) => p.flags.length > 0).map((p) => p.id)));
      setPersonNames({});
      setFilter("all");
    } catch {
      toast.error(t.toasts.scanFailed);
    }
    setBusy(false);
  };

  const toggleDelete = (id) => {
    setDeleteSet((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const visible = useMemo(() => {
    if (filter === "all") return photos;
    if (filter === "noface") return photos.filter((p) => p.faces_count === 0);
    return photos.filter((p) => p.persons.includes(filter));
  }, [photos, filter]);

  const renamePerson = (id, currentLabel) => {
    const name = window.prompt(tp.renameTitle, personNames[id] || currentLabel);
    if (name !== null && name.trim()) setPersonNames((prev) => ({ ...prev, [id]: name.trim() }));
  };

  const handleZip = async () => {
    setZipping(true);
    try {
      const { data } = await axios.post(`${API}/photos/zip`,
        { session_id: sessionId, exclude_ids: [...deleteSet], person_names: personNames },
        { responseType: "blob", timeout: 300000 });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(data);
      a.download = "cleaniq-photos.zip";
      a.click();
      URL.revokeObjectURL(a.href);
      toast.success(tp.zipReady);
    } catch {
      toast.error(t.toasts.scanFailed);
    }
    setZipping(false);
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5" data-testid="photo-organizer-section">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-600 text-white shadow-lg shadow-violet-600/30">
            <Images size={20} />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{tp.title}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{tp.desc}</p>
          </div>
        </div>

        {busy ? (
          <div className="mt-4 flex items-center gap-3 rounded-xl border border-violet-400/30 bg-violet-500/5 p-5" data-testid="photo-analyzing-indicator">
            <Loader2 className="animate-spin text-violet-500" size={20} />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">{tp.analyzing}</p>
          </div>
        ) : (
          <button
            data-testid="photo-upload-button"
            onClick={() => inputRef.current?.click()}
            className="group mt-4 flex w-full items-center gap-4 rounded-xl border-2 border-dashed border-violet-400/40 bg-violet-500/5 p-5 text-start transition-colors hover:border-violet-500 hover:bg-violet-500/10"
          >
            <Lock size={18} className="shrink-0 text-emerald-500" />
            <div>
              <p className="font-bold text-slate-900 dark:text-white">{tp.upload}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{tp.uploadDesc}</p>
            </div>
          </button>
        )}
        <input ref={inputRef} data-testid="photo-upload-input" type="file" accept="image/*" multiple className="hidden" onChange={handleFiles} />
        {!facesEnabled && photos.length > 0 && (
          <p className="mt-2 text-xs font-medium text-amber-500">{tp.facesOff}</p>
        )}
      </section>

      {photos.length > 0 && (
        <>
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4" data-testid="persons-section">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Users size={14} /> {tp.persons} ({persons.length})
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                data-testid="person-filter-all"
                onClick={() => setFilter("all")}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${filter === "all" ? "bg-violet-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}
              >
                {tp.all} ({photos.length})
              </button>
              {persons.map((p) => (
                <span key={p.id} className="flex items-center">
                  <button
                    data-testid={`person-filter-${p.id}`}
                    onClick={() => setFilter(p.id)}
                    className={`flex items-center gap-1.5 rounded-s-full py-1 ps-1 pe-2 text-xs font-semibold transition-colors ${filter === p.id ? "bg-violet-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}
                  >
                    {p.thumb ? (
                      <img src={`data:image/jpeg;base64,${p.thumb}`} alt="" className="h-6 w-6 rounded-full object-cover" />
                    ) : (
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-violet-500/30"><Users size={12} /></span>
                    )}
                    {personNames[p.id] || tp.person(p.index)} ({p.count})
                  </button>
                  <button
                    data-testid={`person-rename-${p.id}`}
                    onClick={() => renamePerson(p.id, tp.person(p.index))}
                    title={tp.renameTitle}
                    className={`rounded-e-full py-1.5 pe-2 ps-1 transition-colors ${filter === p.id ? "bg-violet-600 text-violet-200 hover:text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-violet-500"}`}
                  >
                    <Pencil size={11} />
                  </button>
                </span>
              ))}
              <button
                data-testid="person-filter-noface"
                onClick={() => setFilter("noface")}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${filter === "noface" ? "bg-violet-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}
              >
                {tp.noFaces} ({photos.filter((p) => p.faces_count === 0).length})
              </button>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4" data-testid="photo-grid-section">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm font-bold text-slate-800 dark:text-slate-200">{tp.photosCount(visible.length)}</p>
              <p className="text-xs font-medium text-rose-500" data-testid="marked-delete-info">{tp.markedInfo(deleteSet.size)}</p>
              <p className="text-xs font-medium text-emerald-500">{tp.keepInfo(photos.length - deleteSet.size)}</p>
              <button
                data-testid="download-zip-button"
                onClick={handleZip}
                disabled={zipping || photos.length - deleteSet.size === 0}
                className="ms-auto flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-violet-600/30 transition-colors hover:bg-violet-700 disabled:opacity-50"
              >
                {zipping ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
                {tp.downloadZip}
              </button>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {visible.map((p) => {
                const marked = deleteSet.has(p.id);
                return (
                  <button
                    key={p.id}
                    data-testid={`photo-card-${p.id}`}
                    onClick={() => toggleDelete(p.id)}
                    className={`group relative overflow-hidden rounded-xl border-2 text-start transition-all ${marked ? "border-rose-500 opacity-60" : "border-transparent hover:border-violet-400"}`}
                  >
                    <img src={`data:image/jpeg;base64,${p.thumb}`} alt={p.name} className="aspect-square w-full object-cover" />
                    <div className="absolute top-1 start-1 flex flex-wrap gap-1">
                      {p.is_best && (
                        <span className="flex items-center gap-0.5 rounded bg-emerald-500/95 px-1.5 py-0.5 text-[9px] font-bold text-white" data-testid={`best-shot-badge-${p.id}`}>
                          <Star size={8} fill="white" /> {tp.best}
                        </span>
                      )}
                      {p.flags.map((f) => (
                        <span key={f} className="rounded bg-rose-600/90 px-1.5 py-0.5 text-[9px] font-bold text-white">{tp.flags[f]}</span>
                      ))}
                    </div>
                    <span className={`absolute top-1 end-1 flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${marked ? "bg-rose-600 text-white" : "bg-black/40 text-white opacity-0 group-hover:opacity-100"}`}>
                      ✕
                    </span>
                    <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/70 to-transparent p-1.5">
                      <p className="truncate text-[9px] font-mono text-white/90">{p.name}</p>
                      <p className="text-[9px] font-bold text-white">{tp.quality}: {p.quality}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </>
      )}

      {!photos.length && !busy && (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 py-14 text-slate-400" data-testid="photos-empty-state">
          <Images size={40} strokeWidth={1.2} />
          <p className="text-sm">{tp.empty}</p>
        </div>
      )}
    </div>
  );
}
