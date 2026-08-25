# CleanIQ AI - סייר ובורר קבצים מיותרים למחיקה

## Original Problem Statement
"סייר ובורר קבצי מחשב מיותרים למחיקה ai" - AI-powered explorer & selector for unnecessary computer files to delete.
User emphasis: files marked for deletion must be COMPLETELY redundant (duplicates/temp) and deletion must never harm software or important data.

## User Choices
- Web app: browser folder picking (File System Access API, real deletion) + analysis-only input fallback + server preset demo scans
- AI: GPT-5.4-mini via Emergent LLM key (emergentintegrations)
- Features: scan + AI classification (temp/duplicates/old/large) + real deletion + storage stats
- Languages: Hebrew (RTL, default) + English toggle; dark/light theme

## Architecture
- Backend: FastAPI (/app/backend/server.py), MongoDB (scan history in `scans` collection)
  - POST /api/analyze - file metadata list → rule engine (temp exts, dup hash groups, old >2y, large >100MB, protected system/exe) → GPT-5.4-mini safety review (max 120 candidates, clamped: AI can't upgrade non-duplicates to safe) → per-file category/safety/reason_he/reason_en
  - POST /api/scan-preset - 4 mock presets: downloads, windows_temp, mac_cache, photo_duplicates
  - Duplicate keeper logic: original kept (copy-pattern names "(1)", "- Copy", "עותק" marked deletable); exact-hash duplicate of protected-ext file → duplicate/caution (never safe)
- Frontend: React (/app/frontend/src) - App.js + components (HeaderNav, StorageHero, FolderPickerScan, AnalysisTable, FileDetailsDrawer, DeleteConfirmationModal, SafetyBadge), i18n.js
  - showDirectoryPicker (readwrite) → recursive walk (max 2000 files, skips node_modules/.git/system dirs) → client-side SHA-256 slice hashing for same-size groups → analyze
  - Real deletion via removeEntry in fs mode; SIMULATED deletion in preset/input modes (clearly noted in modal)
  - Recharts donut, framer-motion, sonner toasts, full RTL/LTR switching

## Implemented (June 2026)
- Full MVP: scan (3 modes), AI safety analysis, category tabs + search, safety badges (safe/caution/protected), protected files unselectable, bulk delete with confirmation modal + caution warnings, storage stats hero, details drawer with AI reason + duplicate group view, he/en + dark/light
- Testing: iteration_1 - backend 100%, frontend 100% (pytest at /app/backend/tests/backend_test.py)

## Backlog
- P1: Scan history view (data already saved in Mongo)
- P1: Export report (CSV) of recommendations
- P2: "Move to trash" folder option instead of permanent delete (fs mode)
- P2: Full-file hashing option (deep scan) for absolute duplicate certainty
- P2: Electron desktop wrapper for full-disk scanning
