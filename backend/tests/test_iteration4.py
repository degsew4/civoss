"""Backend tests for CleanIQ iteration 4: photo organizer + gmail demo."""
import os
import io
import zipfile
import hashlib
import numpy as np
import cv2
import pytest
import requests

BASE_URL = os.environ['REACT_APP_BACKEND_URL'].rstrip('/') if os.environ.get('REACT_APP_BACKEND_URL') else 'https://cleanup-ai-2.preview.emergentagent.com'
API = f"{BASE_URL}/api"


def _encode(img):
    ok, buf = cv2.imencode('.jpg', img, [cv2.IMWRITE_JPEG_QUALITY, 90])
    return buf.tobytes() if ok else b''


def _make_sharp():
    rng = np.random.default_rng(1)
    img = rng.integers(20, 230, (600, 600, 3), dtype=np.uint8)
    # add sharp edges
    cv2.rectangle(img, (50, 50), (550, 550), (255, 255, 255), 3)
    cv2.rectangle(img, (150, 150), (450, 450), (0, 0, 0), 3)
    return _encode(img)


def _make_blurred(sharp_bytes):
    img = cv2.imdecode(np.frombuffer(sharp_bytes, np.uint8), cv2.IMREAD_COLOR)
    blur = cv2.GaussianBlur(img, (51, 51), 20)
    return _encode(blur)


def _make_dark():
    img = np.full((600, 600, 3), 15, dtype=np.uint8)
    rng = np.random.default_rng(2)
    img += rng.integers(0, 12, img.shape, dtype=np.uint8)
    return _encode(img)


class TestPhotosAnalyze:
    """POST /api/photos/analyze flag detection & session"""

    @pytest.fixture(scope="class")
    def analyzed(self):
        sharp = _make_sharp()
        blurred = _make_blurred(sharp)
        dark = _make_dark()
        dup = sharp  # exact copy
        files = [
            ("files", ("sharp.jpg", sharp, "image/jpeg")),
            ("files", ("blurred.jpg", blurred, "image/jpeg")),
            ("files", ("dark.jpg", dark, "image/jpeg")),
            ("files", ("dup.jpg", dup, "image/jpeg")),
        ]
        r = requests.post(f"{API}/photos/analyze", files=files, timeout=240)
        assert r.status_code == 200, r.text
        return r.json()

    def test_session_id_and_faces_enabled(self, analyzed):
        assert "session_id" in analyzed and len(analyzed["session_id"]) > 0
        assert analyzed.get("faces_enabled") is True
        assert isinstance(analyzed.get("photos"), list) and len(analyzed["photos"]) == 4

    def test_flags_blurry_dark_duplicate(self, analyzed):
        by_name = {p["name"]: p for p in analyzed["photos"]}
        assert "blurry" in by_name["blurred.jpg"]["flags"], by_name["blurred.jpg"]
        assert "dark" in by_name["dark.jpg"]["flags"], by_name["dark.jpg"]
        assert "duplicate" in by_name["dup.jpg"]["flags"], by_name["dup.jpg"]

    def test_quality_scores(self, analyzed):
        for p in analyzed["photos"]:
            assert 0 <= p["quality"] <= 100

    def test_zip_endpoint(self, analyzed):
        # exclude the blurred one
        exclude = [p["id"] for p in analyzed["photos"] if p["name"] == "blurred.jpg"]
        r = requests.post(f"{API}/photos/zip",
                          json={"session_id": analyzed["session_id"], "exclude_ids": exclude},
                          timeout=60)
        assert r.status_code == 200
        assert r.headers.get("content-type", "").startswith("application/zip")
        zf = zipfile.ZipFile(io.BytesIO(r.content))
        names = zf.namelist()
        assert all(n.startswith("CleanIQ_Photos/") for n in names), names
        # excluded file not present
        assert not any("blurred.jpg" in n for n in names), names
        # non-excluded ones present
        assert any("sharp.jpg" in n for n in names)


class TestFaceGrouping:
    """Face detection & clustering via lena.jpg (real face)."""

    @pytest.fixture(scope="class")
    def lena_bytes(self):
        url = "https://raw.githubusercontent.com/opencv/opencv/master/samples/data/lena.jpg"
        try:
            r = requests.get(url, timeout=30)
            if r.status_code == 200 and len(r.content) > 1000:
                return r.content
        except Exception:
            pass
        pytest.skip("Could not fetch lena.jpg")

    def test_face_detection_and_clustering(self, lena_bytes):
        # upload lena.jpg twice (slightly modified copy to avoid duplicate md5)
        img = cv2.imdecode(np.frombuffer(lena_bytes, np.uint8), cv2.IMREAD_COLOR)
        variant = _encode(cv2.convertScaleAbs(img, alpha=1.05, beta=2))
        files = [
            ("files", ("lena1.jpg", lena_bytes, "image/jpeg")),
            ("files", ("lena2.jpg", variant, "image/jpeg")),
        ]
        r = requests.post(f"{API}/photos/analyze", files=files, timeout=180)
        assert r.status_code == 200
        data = r.json()
        photos = data["photos"]
        # both should have faces
        assert all(p["faces_count"] > 0 for p in photos), photos
        # both should be tagged with same person
        assert photos[0]["main_person"] is not None
        assert photos[0]["main_person"] == photos[1]["main_person"], photos
        assert len(data["persons"]) >= 1
        assert data["persons"][0]["thumb"]  # non-empty base64


class TestGmailDemo:
    def test_gmail_demo(self):
        r = requests.get(f"{API}/gmail/demo", timeout=30)
        assert r.status_code == 200
        emails = r.json()["emails"]
        assert len(emails) == 65
        cats = {}
        for e in emails:
            cats[e["category"]] = cats.get(e["category"], 0) + 1
        assert set(cats.keys()) == {"promotions", "spam", "newsletters", "social", "important"}
        assert cats["promotions"] == 26
        assert cats["spam"] == 14
        assert cats["newsletters"] == 11
        assert cats["social"] == 9
        assert cats["important"] == 5


class TestFilesRegression:
    """Iteration 1-3 preset scan smoke."""
    def test_preset_downloads(self):
        r = requests.post(f"{API}/scan-preset", json={"preset": "downloads", "language": "he"}, timeout=150)
        assert r.status_code == 200
        data = r.json()
        assert "files" in data and len(data["files"]) > 0
        assert "stats" in data
