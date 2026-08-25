import os
import io
import re
import json
import uuid
import random
import asyncio
import logging
import hashlib
import shutil
import zipfile
import time
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import List, Optional

import cv2
import numpy as np
from dotenv import load_dotenv

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

from fastapi import FastAPI, APIRouter, UploadFile, File, HTTPException
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field
from emergentintegrations.llm.chat import LlmChat, UserMessage

client = AsyncIOMotorClient(os.environ['MONGO_URL'])
db = client[os.environ['DB_NAME']]

app = FastAPI()
api = APIRouter(prefix="/api")
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("cleaniq")

TEMP_EXTS = {'.tmp', '.temp', '.log', '.cache', '.bak', '.old', '.dmp', '.chk',
             '.crdownload', '.part', '.partial', '.etl', '.pf', '.thumbcache'}
TEMP_NAMES = {'thumbs.db', '.ds_store'}
TEMP_DIR_PAT = re.compile(r'(^|[/\\])(te?mp|cache|caches|\.cache|logs?|trash|recycle\.bin)([/\\]|$)', re.I)
PROTECTED_EXTS = {'.exe', '.dll', '.sys', '.msi', '.bat', '.cmd', '.so', '.dylib', '.app',
                  '.ini', '.plist', '.db', '.sqlite', '.dat', '.reg', '.key', '.pem', '.config'}
PROTECTED_DIR_PAT = re.compile(r'(windows[/\\]system32|program files|programdata|node_modules|\.git([/\\]|$)|[/\\]system[/\\]|applications[/\\])', re.I)

REASONS = {
    'temp': ('קובץ זמני/מטמון - ניתן למחוק בבטחה, המערכת תיצור אותו מחדש בעת הצורך',
             'Temporary/cache file - safe to delete, the system recreates it when needed'),
    'duplicate_exact': ('כפילות מדויקת (Hash זהה) - העותק המקורי נשמר, עותק זה מיותר לחלוטין',
                        'Exact duplicate (identical hash) - the original copy is kept, this copy is fully redundant'),
    'duplicate_probable': ('כפילות אפשרית (שם וגודל זהים) - מומלץ לוודא לפני מחיקה',
                           'Probable duplicate (same name & size) - verify before deleting'),
    'old': ('קובץ ישן שלא שונה מעל שנתיים - בדוק אם עדיין נחוץ לפני מחיקה',
            'Old file unmodified for 2+ years - check if still needed before deleting'),
    'large': ('קובץ גדול מאוד - ודא שאינו נחוץ לפני מחיקה',
              'Very large file - verify it is not needed before deleting'),
    'protected': ('קובץ מערכת/תוכנה - מחיקה עלולה לפגוע בתוכנות מותקנות. אל תמחק!',
                  'System/application file - deleting may break installed software. Do not delete!'),
    'other': ('לא זוהה כמיותר - מומלץ לשמור על הקובץ',
              'Not identified as redundant - recommended to keep'),
}


class FileInput(BaseModel):
    name: str
    path: str
    size: int
    modified: str
    extension: str = ""
    hash: Optional[str] = None


class AnalyzeRequest(BaseModel):
    files: List[FileInput]
    source: str = "local"
    language: str = "he"
    privacy_mode: bool = True


class AnalyzedFile(BaseModel):
    id: str
    name: str
    path: str
    size: int
    modified: str
    extension: str
    category: str
    safety: str
    reason_he: str
    reason_en: str
    recommended: bool
    dup_group: Optional[str] = None
    ai_verified: bool = False


class PresetRequest(BaseModel):
    preset: str
    language: str = "he"


def classify_rules(files: List[FileInput]):
    results = []
    dup_groups = {}
    hash_map = {}
    namesize_map = {}
    for f in files:
        if f.hash:
            hash_map.setdefault(f.hash, []).append(f)
        else:
            namesize_map.setdefault((f.name.lower(), f.size), []).append(f)

    copy_pat = re.compile(r'(\(\d+\)|[-_ ](copy|עותק)\b)', re.I)
    dup_info = {}
    gid = 0
    for key, group in list(hash_map.items()) + list(namesize_map.items()):
        if len(group) > 1:
            gid += 1
            gname = f"dup-{gid}"
            group.sort(key=lambda x: (bool(copy_pat.search(x.name)), x.modified))
            exact = group[0].hash is not None
            for i, f in enumerate(group):
                dup_info[f.path] = (gname, i > 0, exact)

    for f in files:
        ext = f.extension.lower() if f.extension else ''
        name_l = f.name.lower()
        category, safety, rkey = 'other', 'protected', 'other'
        dup = dup_info.get(f.path)

        if dup and dup[1] and dup[2] and ext in PROTECTED_EXTS and not PROTECTED_DIR_PAT.search(f.path):
            category, safety, rkey = 'duplicate', 'caution', 'duplicate_probable'
        elif PROTECTED_DIR_PAT.search(f.path) or ext in PROTECTED_EXTS:
            category, safety, rkey = 'system', 'protected', 'protected'
        elif dup and dup[1]:
            category = 'duplicate'
            safety = 'safe' if dup[2] else 'caution'
            rkey = 'duplicate_exact' if dup[2] else 'duplicate_probable'
        elif ext in TEMP_EXTS or name_l in TEMP_NAMES or TEMP_DIR_PAT.search(f.path):
            category, safety, rkey = 'temp', 'safe', 'temp'
        elif f.size > 100 * 1024 * 1024:
            category, safety, rkey = 'large', 'caution', 'large'
        else:
            try:
                mod = datetime.fromisoformat(f.modified.replace('Z', '+00:00'))
                if mod.tzinfo is None:
                    mod = mod.replace(tzinfo=timezone.utc)
                if (datetime.now(timezone.utc) - mod).days > 730:
                    category, safety, rkey = 'old', 'caution', 'old'
            except Exception:
                pass

        results.append(AnalyzedFile(
            id=str(uuid.uuid4()), name=f.name, path=f.path, size=f.size,
            modified=f.modified, extension=ext, category=category, safety=safety,
            reason_he=REASONS[rkey][0], reason_en=REASONS[rkey][1],
            recommended=(safety == 'safe'),
            dup_group=dup[0] if dup else None,
        ))
    return results


async def ai_review(results: List[AnalyzedFile], privacy_mode: bool = True):
    candidates = [r for r in results if r.category in ('temp', 'duplicate', 'old', 'large')][:120]
    if not candidates:
        return
    payload = [{
        'id': r.id,
        'name': f'<redacted>{r.extension}' if privacy_mode else r.name,
        'path': '<redacted>' if privacy_mode else r.path,
        'size': r.size,
        'modified': r.modified, 'category': r.category, 'pre_safety': r.safety,
        'is_duplicate_copy': r.category == 'duplicate',
        'in_temp_or_cache_dir': bool(TEMP_DIR_PAT.search(r.path)),
    } for r in candidates]

    chat = LlmChat(
        api_key=os.environ['EMERGENT_LLM_KEY'],
        session_id=f"cleaniq-{uuid.uuid4()}",
        system_message=(
            "You are a highly cautious disk-cleanup safety expert. You review file metadata and decide "
            "if each file is TRULY redundant and 100% safe to delete without harming any software, OS or user data. "
            "STRICT RULES: mark 'safe' ONLY for temp/cache/log files or exact duplicate copies whose original is kept. "
            "Anything related to installed applications, configs, licenses, databases, code projects or system files must be 'protected'. "
            "When in ANY doubt use 'caution'. Never upgrade to 'safe' unless certain. "
            "Respond ONLY with a JSON array, each item: {\"id\": str, \"safety\": \"safe\"|\"caution\"|\"protected\", "
            "\"reason_he\": short Hebrew explanation, \"reason_en\": short English explanation}. No markdown, no extra text."
        ),
    ).with_model("openai", "gpt-5.4-mini")

    msg = UserMessage(text=json.dumps(payload, ensure_ascii=False))
    resp = await asyncio.wait_for(chat.send_message(msg), timeout=90)
    text = resp.strip()
    text = re.sub(r'^```(json)?|```$', '', text, flags=re.M).strip()
    data = json.loads(text)
    by_id = {r.id: r for r in results}
    for item in data:
        r = by_id.get(item.get('id'))
        if not r:
            continue
        new_safety = item.get('safety', r.safety)
        if new_safety not in ('safe', 'caution', 'protected'):
            continue
        if r.safety != 'safe' and new_safety == 'safe' and r.category != 'duplicate':
            new_safety = r.safety
        r.safety = new_safety
        r.recommended = new_safety == 'safe'
        if item.get('reason_he'):
            r.reason_he = item['reason_he']
        if item.get('reason_en'):
            r.reason_en = item['reason_en']
        r.ai_verified = True


def detect_apps(results: List[AnalyzedFile]):
    apps = {}
    for r in results:
        if r.category != 'temp' or r.safety != 'safe':
            continue
        segs = re.split(r'[/\\]', r.path)
        low = [s.lower() for s in segs]
        name = None
        for i, s in enumerate(low):
            if s in ('caches', 'cache', '.cache') and i + 1 < len(segs) - 1:
                name = segs[i + 1]
                break
            if s in ('temp', 'tmp', 'logs', 'log'):
                name = 'System Temp'
                break
        if not name:
            name = 'System Temp'
        if '.' in name and re.match(r'^[a-z]{2,3}\.', name.lower()):
            parts = name.split('.')
            last = parts[-1].lower()
            pick = parts[-2] if last in ('client', 'desktop', 'app', 'xos', 'macos', 'win') and len(parts) >= 3 else parts[-1]
            name = pick.capitalize()
        a = apps.setdefault(name, {'app': name, 'files': 0, 'size': 0, 'file_ids': []})
        a['files'] += 1
        a['size'] += r.size
        a['file_ids'].append(r.id)
    out = sorted(apps.values(), key=lambda x: -x['size'])[:12]
    for a in out:
        a['impact'] = 'high' if a['size'] > 200 * 1024 * 1024 else 'medium' if a['size'] > 20 * 1024 * 1024 else 'low'
    return out


async def run_pipeline(files: List[FileInput], source: str, privacy_mode: bool = True):
    results = classify_rules(files)
    ai_ok = False
    try:
        await ai_review(results, privacy_mode)
        ai_ok = True
    except Exception as e:
        logger.warning(f"AI review failed, using rule-based analysis: {e}")

    total = sum(r.size for r in results)
    reclaimable = sum(r.size for r in results if r.safety == 'safe')
    try:
        await db.scans.insert_one({
            'id': str(uuid.uuid4()), 'source': source, 'total_files': len(results),
            'total_size': total, 'reclaimable': reclaimable, 'ai_verified': ai_ok,
            'created_at': datetime.now(timezone.utc).isoformat(),
        })
    except Exception as e:
        logger.warning(f"scan history save failed: {e}")

    return {'files': [r.model_dump() for r in results], 'ai_verified': ai_ok,
            'apps': detect_apps(results),
            'stats': {'total_files': len(results), 'total_size': total, 'reclaimable': reclaimable}}


@api.get("/")
async def health():
    return {"status": "ok", "app": "CleanIQ AI"}


@api.get("/scans")
async def get_scans():
    docs = await db.scans.find({}, {'_id': 0}).sort('created_at', -1).to_list(20)
    return {'scans': docs}


@api.post("/analyze")
async def analyze(req: AnalyzeRequest):
    return await run_pipeline(req.files[:3000], req.source, req.privacy_mode)


def _mk(name, path, size, days_ago, h=None):
    mod = (datetime.now(timezone.utc) - timedelta(days=days_ago)).isoformat()
    ext = os.path.splitext(name)[1]
    return FileInput(name=name, path=path, size=size, modified=mod, extension=ext, hash=h)


def preset_files(preset: str) -> List[FileInput]:
    rnd = random.Random(42)
    files = []
    if preset == 'downloads':
        files += [
            _mk('ChromeSetup.exe', 'Downloads/ChromeSetup.exe', 98_500_000, 420),
            _mk('ChromeSetup (1).exe', 'Downloads/ChromeSetup (1).exe', 98_500_000, 415, 'h-chrome'),
            _mk('ChromeSetup (2).exe', 'Downloads/ChromeSetup (2).exe', 98_500_000, 400, 'h-chrome'),
            _mk('movie_trailer.mp4.crdownload', 'Downloads/movie_trailer.mp4.crdownload', 312_000_000, 190),
            _mk('report_final.pdf', 'Downloads/report_final.pdf', 2_400_000, 30, 'h-report'),
            _mk('report_final - Copy.pdf', 'Downloads/report_final - Copy.pdf', 2_400_000, 28, 'h-report'),
            _mk('ubuntu-22.04.iso', 'Downloads/ubuntu-22.04.iso', 4_700_000_000, 800),
            _mk('vacation_photos.zip', 'Downloads/vacation_photos.zip', 1_850_000_000, 900),
            _mk('invoice_2024.pdf', 'Downloads/invoice_2024.pdf', 340_000, 500),
            _mk('presentation.pptx', 'Downloads/presentation.pptx', 45_000_000, 15),
        ]
    elif preset == 'windows_temp':
        for i in range(14):
            files.append(_mk(f'tmp{rnd.randint(1000,9999)}.tmp', f'AppData/Local/Temp/tmp{i}.tmp', rnd.randint(10_000, 8_000_000), rnd.randint(5, 300)))
        files += [
            _mk('setup.log', 'AppData/Local/Temp/setup.log', 4_200_000, 200),
            _mk('MpCmdRun.log', 'Windows/Temp/MpCmdRun.log', 18_000_000, 90),
            _mk('memory.dmp', 'Windows/Temp/memory.dmp', 780_000_000, 150),
            _mk('kernel32.dll', 'Windows/System32/kernel32.dll', 720_000, 1200),
            _mk('drivers.sys', 'Windows/System32/drivers.sys', 310_000, 1200),
        ]
    elif preset == 'mac_cache':
        apps = ['com.apple.Safari', 'com.google.Chrome', 'com.spotify.client', 'com.slack.Slack']
        for a in apps:
            files.append(_mk('Cache.db', f'Library/Caches/{a}/Cache.db', rnd.randint(5_000_000, 400_000_000), rnd.randint(10, 200)))
            files.append(_mk('data.cache', f'Library/Caches/{a}/data.cache', rnd.randint(1_000_000, 90_000_000), rnd.randint(10, 200)))
        files += [
            _mk('.DS_Store', 'Documents/.DS_Store', 12_000, 40),
            _mk('sleepimage', 'private/var/vm/sleepimage', 2_100_000_000, 20),
            _mk('com.apple.loginitems.plist', 'Library/Preferences/com.apple.loginitems.plist', 8_000, 300),
        ]
    elif preset == 'app_booster':
        boost_apps = [
            ('com.google.Chrome', 480_000_000, 6),
            ('com.adobe.Photoshop', 310_000_000, 4),
            ('us.zoom.xos', 145_000_000, 3),
            ('com.spotify.client', 95_000_000, 5),
            ('org.telegram.desktop', 62_000_000, 4),
            ('com.whatsapp.WhatsApp', 28_000_000, 3),
        ]
        for bundle, total_sz, n in boost_apps:
            for j in range(n):
                files.append(_mk(f'cache_{j}.cache', f'Library/Caches/{bundle}/cache_{j}.cache',
                                 total_sz // n, rnd.randint(5, 120)))
        for i in range(8):
            files.append(_mk(f'tmp{rnd.randint(1000,9999)}.tmp', f'AppData/Local/Temp/tmp_b{i}.tmp',
                             rnd.randint(500_000, 40_000_000), rnd.randint(3, 90)))
        files += [
            _mk('old_app_leftover.log', 'AppData/Local/UninstalledApp/logs/old_app_leftover.log', 88_000_000, 400),
            _mk('crash_report.dmp', 'Library/Logs/DiagnosticReports/crash_report.dmp', 120_000_000, 60),
            _mk('project_notes.docx', 'Documents/project_notes.docx', 250_000, 10),
        ]
    else:  # photo_duplicates
        for i in range(1, 7):
            h = f'h-img{i}'
            sz = rnd.randint(2_000_000, 9_000_000)
            files.append(_mk(f'IMG_{1000+i}.jpg', f'Pictures/Camera/IMG_{1000+i}.jpg', sz, 400 + i))
            files.append(_mk(f'IMG_{1000+i}.jpg', f'Pictures/Backup/IMG_{1000+i}.jpg', sz, 400 + i, h))
            files[-2].hash = h
        files += [
            _mk('wedding_video.mov', 'Pictures/wedding_video.mov', 3_900_000_000, 1100),
            _mk('screenshot_2021.png', 'Pictures/Screenshots/screenshot_2021.png', 1_400_000, 1300),
        ]
    return files


@api.post("/scan-preset")
async def scan_preset(req: PresetRequest):
    files = preset_files(req.preset)
    return await run_pipeline(files, f"preset:{req.preset}")


# ---------- Photo Organizer (private, on-server face detection) ----------
PHOTO_DIR = Path('/tmp/cleaniq_photos')
MODELS_DIR = ROOT_DIR / 'models'
_face_models = {}


def get_face_models():
    if 'loaded' not in _face_models:
        try:
            _face_models['det'] = cv2.FaceDetectorYN.create(str(MODELS_DIR / 'yunet.onnx'), "", (320, 320), 0.6, 0.3, 500)
            _face_models['rec'] = cv2.FaceRecognizerSF.create(str(MODELS_DIR / 'sface.onnx'), "")
            _face_models['loaded'] = True
        except Exception as e:
            logger.warning(f"face models unavailable: {e}")
            _face_models['loaded'] = False
    return _face_models


def _colorfulness(img):
    b, g, r = img[:, :, 0].astype(float), img[:, :, 1].astype(float), img[:, :, 2].astype(float)
    rg = np.abs(r - g)
    yb = np.abs(0.5 * (r + g) - b)
    return float(np.sqrt(rg.std() ** 2 + yb.std() ** 2) + 0.3 * np.sqrt(rg.mean() ** 2 + yb.mean() ** 2))


def _thumb_b64(img, max_side=220, q=70):
    h, w = img.shape[:2]
    s = max_side / max(h, w)
    if s < 1:
        img = cv2.resize(img, (int(w * s), int(h * s)))
    ok, buf = cv2.imencode('.jpg', img, [cv2.IMWRITE_JPEG_QUALITY, q])
    return base64.b64encode(buf).decode() if ok else ""


def _dhash(gray):
    small = cv2.resize(gray, (9, 8))
    return (small[:, 1:] > small[:, :-1]).flatten()


def _sweep_old_sessions():
    if not PHOTO_DIR.exists():
        return
    cutoff = time.time() - 3600
    for d in PHOTO_DIR.iterdir():
        try:
            if d.is_dir() and d.stat().st_mtime < cutoff:
                shutil.rmtree(d, ignore_errors=True)
        except Exception:
            pass


import base64


@api.post("/photos/analyze")
async def photos_analyze(files: List[UploadFile] = File(...)):
    _sweep_old_sessions()
    session_id = uuid.uuid4().hex
    sdir = PHOTO_DIR / session_id
    sdir.mkdir(parents=True, exist_ok=True)
    models = get_face_models()

    photos = []
    face_records = []
    hashes = {}
    meta = {}

    for idx, uf in enumerate(files[:60]):
        data = await uf.read()
        if not data or len(data) > 25 * 1024 * 1024:
            continue
        pid = f"p{idx}"
        safe_name = re.sub(r'[^\w.\-]', '_', uf.filename or f'{pid}.jpg')
        fname = f"{pid}__{safe_name}"
        (sdir / fname).write_bytes(data)

        img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
        if img is None:
            continue
        h, w = img.shape[:2]
        scale = 1000 / max(h, w)
        if scale < 1:
            img = cv2.resize(img, (int(w * scale), int(h * scale)))
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

        sharp = float(cv2.Laplacian(gray, cv2.CV_64F).var())
        bright = float(gray.mean())
        contrast = float(gray.std())
        color = _colorfulness(img)

        md5 = hashlib.md5(data).hexdigest()
        duplicate_of = hashes.get(md5)
        hashes.setdefault(md5, pid)

        flags = []
        if duplicate_of:
            flags.append('duplicate')
        if sharp < 45:
            flags.append('blurry')
        if bright < 50:
            flags.append('dark')
        elif bright > 205:
            flags.append('bright')

        quality = round((0.4 * min(1, sharp / 300) + 0.3 * (1 - min(1, abs(bright - 125) / 125))
                         + 0.15 * min(1, contrast / 64) + 0.15 * min(1, color / 80)) * 100)

        faces_count = 0
        if models.get('loaded'):
            try:
                ih, iw = img.shape[:2]
                models['det'].setInputSize((iw, ih))
                _, dets = models['det'].detect(img)
                if dets is not None:
                    for face in dets:
                        x, y, fw, fh = [max(0, int(v)) for v in face[:4]]
                        if fw < 24 or fh < 24:
                            continue
                        emb = models['rec'].feature(models['rec'].alignCrop(img, face)).flatten()
                        crop = img[y:min(ih, y + fh), x:min(iw, x + fw)]
                        face_records.append({'pid': pid, 'emb': emb, 'area': fw * fh,
                                             'crop': _thumb_b64(crop, 80, 65) if crop.size else ""})
                        faces_count += 1
            except Exception as e:
                logger.warning(f"face detect failed on {fname}: {e}")

        photos.append({
            'id': pid, 'name': safe_name, 'size': len(data),
            'thumb': _thumb_b64(img), 'sharpness': round(sharp, 1),
            'brightness': round(bright, 1), 'quality': quality,
            'flags': flags, 'duplicate_of': duplicate_of,
            'faces_count': faces_count, 'persons': [], 'main_person': None,
            'is_best': False, 'sim_group': None, '_dhash': _dhash(gray),
        })
        meta[pid] = {'file': fname}

    # best-shot picker: group near-identical photos (perceptual hash), keep sharpest
    sim_groups = []
    for p in photos:
        placed = False
        for g in sim_groups:
            if int(np.count_nonzero(p['_dhash'] != g[0]['_dhash'])) <= 10:
                g.append(p)
                placed = True
                break
        if not placed:
            sim_groups.append([p])
    gnum = 0
    for g in sim_groups:
        if len(g) < 2:
            continue
        gnum += 1
        gid = f"sim-{gnum}"
        best = max(g, key=lambda x: x['sharpness'])
        for p in g:
            p['sim_group'] = gid
            if p is best:
                p['is_best'] = True
            elif 'similar' not in p['flags'] and 'duplicate' not in p['flags']:
                p['flags'].append('similar')
    for p in photos:
        del p['_dhash']

    clusters = []
    for rec in face_records:
        emb = rec['emb']
        best_i, best_s = -1, 0.0
        for i, c in enumerate(clusters):
            s = float(np.dot(emb, c['centroid']) / (np.linalg.norm(emb) * np.linalg.norm(c['centroid']) + 1e-9))
            if s > best_s:
                best_s, best_i = s, i
        if best_i >= 0 and best_s >= 0.40:
            c = clusters[best_i]
            c['embs'].append(emb)
            c['centroid'] = np.mean(c['embs'], axis=0)
        else:
            clusters.append({'embs': [emb], 'centroid': emb, 'thumb': rec['crop']})
            best_i = len(clusters) - 1
        rec['cluster'] = best_i

    by_pid = {p['id']: p for p in photos}
    best_area = {}
    for rec in face_records:
        p = by_pid.get(rec['pid'])
        if not p:
            continue
        cid = f"person-{rec['cluster'] + 1}"
        if cid not in p['persons']:
            p['persons'].append(cid)
        if rec['area'] > best_area.get(rec['pid'], 0):
            best_area[rec['pid']] = rec['area']
            p['main_person'] = cid

    persons = []
    for i, c in enumerate(clusters):
        cid = f"person-{i + 1}"
        count = sum(1 for p in photos if cid in p['persons'])
        persons.append({'id': cid, 'index': i + 1, 'count': count, 'thumb': c['thumb']})

    for p in photos:
        meta[p['id']].update({'main_person': p['main_person'], 'flags': p['flags']})
    (sdir / 'meta.json').write_text(json.dumps(meta))

    return {'session_id': session_id, 'photos': photos, 'persons': persons,
            'faces_enabled': bool(models.get('loaded'))}


class ZipRequest(BaseModel):
    session_id: str
    exclude_ids: List[str] = []
    person_names: dict = {}


@api.post("/photos/zip")
async def photos_zip(req: ZipRequest):
    sdir = PHOTO_DIR / re.sub(r'[^a-f0-9]', '', req.session_id)
    meta_path = sdir / 'meta.json'
    if not meta_path.exists():
        raise HTTPException(status_code=404, detail="session not found")
    meta = json.loads(meta_path.read_text())
    exclude = set(req.exclude_ids)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as zf:
        for pid, m in meta.items():
            if pid in exclude:
                continue
            src = sdir / m['file']
            if not src.exists():
                continue
            mp = m.get('main_person')
            if mp:
                custom = re.sub(r'[^\w\u0590-\u05FF \-]', '', req.person_names.get(mp, '')).strip()[:40]
                folder = custom or mp.replace('person-', 'Person_')
            else:
                folder = 'Others'
            zf.writestr(f"CleanIQ_Photos/{folder}/{m['file'].split('__', 1)[1]}", src.read_bytes())
    buf.seek(0)
    return StreamingResponse(buf, media_type='application/zip',
                             headers={'Content-Disposition': 'attachment; filename="cleaniq-photos.zip"'})


# ---------- Gmail demo ----------
GMAIL_SENDERS = {
    'promotions': [('AliExpress Deals', 'מבצע ענק! עד 70% הנחה לזמן מוגבל'), ('Booking.com', 'Weekend deals just for you'),
                   ('Groupon', 'קופונים חמים לסוף השבוע'), ('SHEIN', 'New arrivals - extra 20% off'),
                   ('Wolt Promos', 'משלוח חינם היום בלבד!'), ('eBay Deals', 'Daily deals you cannot miss')],
    'spam': [('lottery-winner.biz', 'You WON $1,000,000 - claim NOW!!!'), ('crypto-x100.io', 'הזדמנות השקעה של פעם בחיים'),
             ('unknown-sender.ru', 'Urgent: verify your account'), ('free-iphone.net', 'זכית באייפון 17 - לחץ כאן')],
    'newsletters': [('TechCrunch', 'This week in tech'), ('Ynet עדכונים', 'תקציר החדשות היומי'),
                    ('Medium Digest', 'Stories picked for you'), ('Calcalist', 'ניוזלטר שוק ההון')],
    'social': [('Facebook', 'יש לך 5 התראות חדשות'), ('Instagram', 'someone liked your photo'),
               ('LinkedIn', 'You appeared in 12 searches'), ('TikTok', 'סרטונים חדשים בשבילך')],
    'important': [('הבנק שלך', 'אישור העברה בנקאית'), ('Google Security', 'New sign-in on your device'),
                  ('קופת חולים', 'תזכורת לתור'), ('העבודה', 'סיכום פגישה - נא לאשר')],
}


@api.get("/gmail/demo")
async def gmail_demo():
    rnd = random.Random(7)
    counts = {'promotions': 26, 'spam': 14, 'newsletters': 11, 'social': 9, 'important': 5}
    emails = []
    i = 0
    for cat, n in counts.items():
        pool = GMAIL_SENDERS[cat]
        for j in range(n):
            sender, subject = pool[j % len(pool)]
            emails.append({
                'id': f'm{i}', 'category': cat, 'sender': sender,
                'subject': subject if j < len(pool) else f"{subject} ({j})",
                'size': rnd.randint(8_000, 2_500_000),
                'days_ago': rnd.randint(0, 180),
            })
            i += 1
    rnd.shuffle(emails)
    return {'emails': emails}


app.include_router(api)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
