"""Iteration 2 backend tests: /api/scans, app_booster preset with apps array, privacy_mode."""
import os
from datetime import datetime, timezone, timedelta

import pytest
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL')
if not BASE_URL:
    with open('/app/frontend/.env') as f:
        for line in f:
            if line.startswith('REACT_APP_BACKEND_URL='):
                BASE_URL = line.split('=', 1)[1].strip()
                break
BASE_URL = BASE_URL.rstrip('/')

TIMEOUT = 180


def _iso(days_ago):
    return (datetime.now(timezone.utc) - timedelta(days=days_ago)).isoformat()


@pytest.fixture(scope="module")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


# --- GET /api/scans ---
def test_get_scans_no_objectid_and_shape(session):
    # Trigger a preset scan first to ensure at least one record exists
    r = session.post(f"{BASE_URL}/api/scan-preset", json={"preset": "downloads", "language": "he"}, timeout=TIMEOUT)
    assert r.status_code == 200, r.text

    r = session.get(f"{BASE_URL}/api/scans", timeout=30)
    assert r.status_code == 200, r.text
    data = r.json()
    assert "scans" in data
    scans = data["scans"]
    assert isinstance(scans, list)
    assert len(scans) > 0
    assert len(scans) <= 20

    # No ObjectId should leak
    for s in scans:
        assert "_id" not in s
        for k in ("source", "total_files", "total_size", "reclaimable", "ai_verified", "created_at"):
            assert k in s, f"missing key {k} in {s}"

    # Newest first
    dates = [s["created_at"] for s in scans]
    assert dates == sorted(dates, reverse=True)


# --- app_booster preset ---
def test_app_booster_preset_apps_array(session):
    r = session.post(f"{BASE_URL}/api/scan-preset", json={"preset": "app_booster", "language": "he"}, timeout=TIMEOUT)
    assert r.status_code == 200, r.text
    data = r.json()
    assert "files" in data and "apps" in data
    apps = data["apps"]
    assert isinstance(apps, list) and len(apps) > 0

    for a in apps:
        for k in ("app", "files", "size", "file_ids", "impact"):
            assert k in a
        assert a["impact"] in ("high", "medium", "low")
        assert a["files"] == len(a["file_ids"])
        # Impact thresholds: high>200MB, medium>20MB, else low
        if a["size"] > 200 * 1024 * 1024:
            assert a["impact"] == "high"
        elif a["size"] > 20 * 1024 * 1024:
            assert a["impact"] == "medium"
        else:
            assert a["impact"] == "low"

    app_names = {a["app"] for a in apps}
    # Prettified bundle IDs. Chrome bundle: com.google.Chrome -> code takes parts[-1]='Chrome' -> capitalize -> 'Chrome'
    # com.spotify.client -> last is 'client' (in list) -> pick parts[-2]='spotify' -> 'Spotify'
    # us.zoom.xos -> last='xos' (in list) -> parts[-2]='zoom' -> 'Zoom'
    assert "Spotify" in app_names, f"got {app_names}"
    assert "Zoom" in app_names, f"got {app_names}"


# --- privacy_mode analyze ---
def _sample_payload():
    return {
        "files": [
            {"name": "cache.tmp", "path": "AppData/Local/Temp/cache.tmp", "size": 5000, "modified": _iso(10), "extension": ".tmp"},
            {"name": "photo.jpg", "path": "Pictures/photo.jpg", "size": 3_000_000, "modified": _iso(30), "extension": ".jpg", "hash": "h1"},
            {"name": "photo - Copy.jpg", "path": "Pictures/photo - Copy.jpg", "size": 3_000_000, "modified": _iso(28), "extension": ".jpg", "hash": "h1"},
        ],
        "source": "test",
        "language": "en",
    }


@pytest.mark.parametrize("privacy", [True, False])
def test_analyze_privacy_mode(session, privacy):
    payload = _sample_payload()
    payload["privacy_mode"] = privacy
    r = session.post(f"{BASE_URL}/api/analyze", json=payload, timeout=TIMEOUT)
    assert r.status_code == 200, r.text
    data = r.json()
    assert "files" in data and len(data["files"]) == 3
    by_name = {f["name"]: f for f in data["files"]}
    assert by_name["cache.tmp"]["category"] == "temp"
    assert by_name["cache.tmp"]["safety"] == "safe"
    # Duplicate copy still identified
    assert by_name["photo - Copy.jpg"]["category"] == "duplicate"
