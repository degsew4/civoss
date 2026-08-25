"""Backend tests for CleanIQ AI - analyze + preset scan endpoints."""
import os
from datetime import datetime, timezone, timedelta

import pytest
import requests

BASE_URL = os.environ['REACT_APP_BACKEND_URL'].rstrip('/') if os.environ.get('REACT_APP_BACKEND_URL') else None
if not BASE_URL:
    # Fallback: read frontend .env
    with open('/app/frontend/.env') as f:
        for line in f:
            if line.startswith('REACT_APP_BACKEND_URL='):
                BASE_URL = line.split('=', 1)[1].strip().rstrip('/')
                break

TIMEOUT = 180


def _iso(days_ago):
    return (datetime.now(timezone.utc) - timedelta(days=days_ago)).isoformat()


@pytest.fixture(scope="module")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


def test_health(session):
    r = session.get(f"{BASE_URL}/api/", timeout=30)
    assert r.status_code == 200
    d = r.json()
    assert d.get("status") == "ok"


def test_analyze_mixed(session):
    payload = {
        "files": [
            {"name": "cache.tmp", "path": "AppData/Local/Temp/cache.tmp", "size": 5000, "modified": _iso(10), "extension": ".tmp"},
            {"name": "photo.jpg", "path": "Pictures/photo.jpg", "size": 3000000, "modified": _iso(30), "extension": ".jpg", "hash": "h-dup1"},
            {"name": "photo - Copy.jpg", "path": "Pictures/photo - Copy.jpg", "size": 3000000, "modified": _iso(28), "extension": ".jpg", "hash": "h-dup1"},
            {"name": "kernel32.dll", "path": "Windows/System32/kernel32.dll", "size": 720000, "modified": _iso(500), "extension": ".dll"},
            {"name": "big.iso", "path": "Downloads/big.iso", "size": 500 * 1024 * 1024, "modified": _iso(50), "extension": ".iso"},
            {"name": "old_doc.txt", "path": "Documents/old_doc.txt", "size": 20000, "modified": _iso(1200), "extension": ".txt"},
            {"name": "recent.docx", "path": "Documents/recent.docx", "size": 30000, "modified": _iso(5), "extension": ".docx"},
        ],
        "source": "test",
        "language": "he",
    }
    r = session.post(f"{BASE_URL}/api/analyze", json=payload, timeout=TIMEOUT)
    assert r.status_code == 200, r.text
    data = r.json()
    assert "files" in data and "stats" in data
    files = data["files"]
    assert len(files) == 7
    by_name = {f["name"]: f for f in files}

    # temp
    assert by_name["cache.tmp"]["category"] == "temp"
    assert by_name["cache.tmp"]["safety"] == "safe"

    # duplicate - the "Copy" file should be the marked duplicate
    dup_copy = by_name["photo - Copy.jpg"]
    orig = by_name["photo.jpg"]
    assert dup_copy["category"] == "duplicate"
    assert dup_copy["safety"] == "safe"
    assert orig["category"] != "duplicate" or orig["safety"] != "safe"
    assert dup_copy["dup_group"] == orig["dup_group"]

    # system/protected
    dll = by_name["kernel32.dll"]
    assert dll["category"] == "system"
    assert dll["safety"] == "protected"

    # large
    big = by_name["big.iso"]
    assert big["category"] == "large"
    assert big["safety"] == "caution"

    # old
    old = by_name["old_doc.txt"]
    assert old["category"] == "old"
    assert old["safety"] == "caution"

    # recent regular
    rec = by_name["recent.docx"]
    assert rec["category"] == "other"
    assert rec["safety"] == "protected"

    # response contract
    for f in files:
        for k in ("id", "reason_he", "reason_en", "recommended", "ai_verified"):
            assert k in f


@pytest.mark.parametrize("preset", ["downloads", "windows_temp", "mac_cache", "photo_duplicates"])
def test_scan_preset(session, preset):
    r = session.post(f"{BASE_URL}/api/scan-preset", json={"preset": preset, "language": "he"}, timeout=TIMEOUT)
    assert r.status_code == 200, r.text
    data = r.json()
    assert "files" in data and "stats" in data and "ai_verified" in data
    assert len(data["files"]) > 0
    stats = data["stats"]
    assert stats["total_files"] == len(data["files"])
    assert stats["reclaimable"] >= 0

    # spot checks
    if preset == "downloads":
        names = [f["name"] for f in data["files"]]
        # duplicate copy should be present and flagged safe as duplicate
        copy_file = next((f for f in data["files"] if "Copy" in f["name"] or "(1)" in f["name"] or "(2)" in f["name"]), None)
        assert copy_file is not None
    if preset == "windows_temp":
        # kernel32.dll must be protected system
        sysf = next((f for f in data["files"] if f["name"] == "kernel32.dll"), None)
        assert sysf is not None
        assert sysf["safety"] == "protected"
