"""اختبارات خدمة الذكاء الاصطناعي عبر HTTP (كما يستدعيها الباك إند C#)."""
import os

import pytest
from fastapi.testclient import TestClient

from scq_ai import ocr
from service.main import app

c = TestClient(app)
FX = os.path.join(os.path.dirname(__file__), "fixtures")


def test_health():
    assert c.get("/health").json()["status"] == "ok"


def test_sentiment_and_assistant():
    assert c.post("/sentiment", json={"text": "مش كويس والزحمه وحشه", "stars": 2}).json()["label"] == "negative"
    services = [{"id": 1, "name": "إثبات قيد", "description": "", "department": "شؤون الطلاب", "avg_minutes": 5,
                 "documents": [{"name": "صورة البطاقة", "is_mandatory": True}]}]
    r = c.post("/assistant", json={"question": "محتاج ايه لاثبات القيد", "services": services,
                                   "waits": {"1": {"ahead": 3, "minutes": 15}}}).json()
    assert r["matched"]["id"] == 1 and "صورة البطاقة" in r["answer"] and "15" in r["answer"]
    assert c.post("/assistant", json={"question": "x", "services": services}).status_code == 422


def test_wait_predict_without_model(tmp_path, monkeypatch):
    from scq_ai import wait_model
    monkeypatch.setattr(wait_model, "MODEL_DIR", str(tmp_path))
    r = c.post("/wait/predict", json={"service_id": 1, "avg_minutes": 5, "ahead": 3, "open_counters": 1,
                                      "when": "2026-12-01T10:00:00"}).json()
    assert r == {"minutes": None}
    rows = [{"ahead": 1, "open_counters": 1, "avg_minutes": 5, "when": "2026-12-01T10:00:00", "service_id": 1,
             "wait_minutes": 5}] * 10
    assert c.post("/wait/train", json={"rows": rows}).json()["trained"] is False


def test_forecast():
    r = c.post("/forecast", json={"arrivals_local": ["2026-11-30T10:05:00"] * 8, "durations_min": [6],
                                  "today": "2026-12-07", "holidays": ["2026-12-08"], "weeks": 4}).json()
    assert r["days"][0]["peak_hour"] == 10 and r["days"][1]["closed"] is True


@pytest.mark.skipif(not ocr.available(), reason="Tesseract غير مثبّت")
def test_document_analyze_returns_candidates_not_decision():
    data = open(os.path.join(FX, "id_clean.jpg"), "rb").read()
    r = c.post("/documents/analyze", files={"file": ("id.jpg", data, "image/jpeg")},
               data={"content_type": "image/jpeg", "required_doc_name": "صورة البطاقة الشخصية", "check_nid": "true"}).json()
    assert r["quality"]["ok"] in (True, False) and r["ocr"]["doc_type"] == "national_id"
    assert "30503131285319" in r["ocr"]["nid_candidates"]  # الباك إند يطابقه بالبصمة ثم يحذفه
