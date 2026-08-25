import os
import re
import json
import uuid
import random
import asyncio
import logging
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import List, Optional

from dotenv import load_dotenv

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

from fastapi import FastAPI, APIRouter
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


app.include_router(api)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
