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
- Iteration 2: Privacy Shield (contents never leave device; anonymize toggle default ON redacts names/paths from AI - privacy_mode param), App Booster (per-app cache grouping via detect_apps, impact tiers, one-click select, app_booster preset), Scan History (GET /api/scans + ScanHistory.js), Deep duplicate scan toggle (full-file client hashing), CSV report export (BOM, he/en), Trash-instead-of-delete (fs mode moves files to CleanIQ_Trash folder, skipped in rescans)
- Testing: iteration_1 & iteration_2 - backend 100%, frontend 100% (pytest at /app/backend/tests/)

- Iteration 3 (June 2026): Trash Restore panel (fs mode, restore from CleanIQ_Trash with one click), Cleanup Health Score (0-100 ring in StorageHero, rises after cleaning), Scheduled Reminders (localStorage: cleaniq_last_scan + cleaniq_reminder_weeks; overdue banner + frequency select 1/2/4 weeks), PDF Summary (reportPdf.js - print-window styled report with score, savings, category bars, top files; Hebrew-safe)
- Testing: iteration_1/2/3 - backend 100%, frontend 100%

- Iteration 4 (June 2026): Smart Photo Organizer - POST /api/photos/analyze (multipart, up to 60): OpenCV YuNet face detection + SFace embeddings (models in /app/backend/models/), private on-server processing, person clustering (cosine>=0.40), flags blurry/dark/bright/duplicate(md5), local quality score; POST /api/photos/zip → CleanIQ_Photos/Person_N|Others folders excluding marked; sessions in /tmp/cleaniq_photos (1h TTL). Gmail Cleanup DEMO (MOCKED): GET /api/gmail/demo (65 emails, 5 categories), category cards, protected 'important', bulk clean simulation, inbox speed gauge. Main nav tabs files/photos/gmail.
- Testing: iterations 1-4 all 100% backend + frontend
- Iteration 5 (June 2026): Best Shot Picker - perceptual dHash grouping (hamming<=10), sharpest photo in each similar group marked is_best (star badge), others flagged 'similar' + preselected for deletion. Person Naming - rename person chips (pencil → prompt), custom names (Hebrew supported, sanitized) become ZIP folder names via person_names in ZipRequest. Verified via curl + UI screenshot.
- Gmail OAuth playbook received from integration_expert (Flow, scopes gmail.readonly/modify/labels, redirect REACT_APP_BACKEND_URL/api/oauth/gmail/callback, access_type=offline+prompt=consent, token storage in Mongo). AWAITING user's GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET to implement real Gmail + Drive.

## Open user request (awaiting)
- Real Gmail + Drive integration: user confirmed will create Google Cloud OAuth Client (ID+Secret) and send in chat. When received: integrate Gmail API (bulk delete promotions/spam/newsletters) + Drive scan (duplicates/large). MUST call integration_expert for Google OAuth playbook first.
- User also selected "external AI service" for faces and "AI beauty score" - current implementation is local/private per privacy priority; can add external option on request.

## Backlog
- P2: Cap/TTL on Mongo scans collection
- P2: Trash restore UI (browse CleanIQ_Trash and restore files)
- P2: Electron desktop wrapper for full-disk scanning
- P2: Robust app-name detection for direct files inside cache dirs
