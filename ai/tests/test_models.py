"""اختبارات وحدة لمكونات scq_ai بدون أي سيرفر أو قاعدة بيانات."""
import io
from datetime import date, datetime, timedelta

import numpy as np
from PIL import Image

from scq_ai import assistant, doc_quality, forecast, sentiment, wait_model
from scq_ai.synthetic import simulate
from scq_ai.text import norm

SERVICES = [
    {"id": 1, "name": "إثبات قيد", "description": "شهادة تفيد قيد الطالب", "department": "شؤون الطلاب",
     "avg_minutes": 5, "documents": [{"name": "صورة البطاقة", "is_mandatory": True},
                                     {"name": "صورة شخصية", "is_mandatory": False}]},
    {"id": 2, "name": "سداد المصروفات", "description": "", "department": "الخزينة", "avg_minutes": 4, "documents": []},
]


def test_norm_unifies_arabic():
    assert norm("إثبات القيد") == norm("اثبات القيد") and norm("مدرسة") == "مدرسه"


def test_sentiment_with_negation():
    assert sentiment.analyze("خدمة ممتازة وسريعة شكرا")["label"] == "positive"
    assert sentiment.analyze("مش كويس خالص والزحمه وحشه")["label"] == "negative"
    assert sentiment.analyze("مش وحش")["label"] == "positive"
    assert sentiment.analyze("", stars=1)["label"] == "negative"
    assert "الانتظار" in sentiment.analyze("الانتظار كان طويل")["topics"]


def test_wait_model_beats_rule_and_is_used(tmp_path, monkeypatch):
    monkeypatch.setattr(wait_model, "MODEL_DIR", str(tmp_path))
    assert wait_model.predict(1, 5, 3, 1, datetime(2026, 12, 1, 10)) is None  # لا موديل بعد
    rows = simulate(days=90)
    res = wait_model.train([r[:6] for r in rows], [r[6] for r in rows])
    assert res["trained"] and res["mae_minutes"] < res["baseline_mae_minutes"] and res["used"]
    assert wait_model.predict(1, 5, 3, 1, datetime(2026, 12, 1, 10)) is not None
    assert wait_model.train([[1, 1, 5, 9, 0, 1]] * 10, [5] * 10)["trained"] is False


def test_forecast_plain_data():
    today = date(2026, 12, 7)  # الاثنين
    arrivals = [datetime(2026, 11, 30, 10, m) for m in range(0, 60, 6)] * 4  # 10 كل اثنين الساعة 10 × 4 أسابيع
    r = forecast.forecast(arrivals, [6.0, 6.0], 5, today, {today + timedelta(days=1)}, weeks=4)
    assert r["avg_service_minutes"] == 6.0 and r["days"][0]["peak_hour"] == 10
    assert r["days"][0]["hours"][0]["expected_tickets"] == 10.0 and r["days"][1]["closed"] is True


def test_assistant_answers_from_catalog_only():
    r = assistant.answer("ايه الورق المطلوب لأثبات القيد؟", SERVICES, lambda sid: {"ahead": 2, "minutes": 10})
    assert r["matched"]["id"] == 1 and "صورة البطاقة" in r["answer"] and "(اختياري)" in r["answer"]
    assert assistant.answer("فاتني الدور اعمل ايه", SERVICES)["matched"]["type"] == "faq"
    assert assistant.answer("كم سعر البيتزا", SERVICES)["matched"] is None


def test_doc_quality_detects_blur():
    def png(arr):
        b = io.BytesIO(); Image.fromarray(arr).save(b, format="PNG"); return b.getvalue()
    sharp = np.random.default_rng(0).integers(0, 255, (700, 900), dtype=np.uint8)
    assert doc_quality.check(png(sharp), "image/png")["ok"] is True
    assert "الصورة غير واضحة (مهزوزة)" in doc_quality.check(png(np.full((700, 900), 128, np.uint8)), "image/png")["issues"]
