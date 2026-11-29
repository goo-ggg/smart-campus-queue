from datetime import timedelta

from app.ai import sentiment, wait_model
from app.models import Rating, Ticket, TicketStatus
from app.timeutil import local_now, utcnow
from scripts.gen_synthetic_tickets import simulate


def _history(env, n=40):
    """تذاكر منتهية في الأسابيع الماضية (بدون بيانات شخصية جديدة)."""
    with env.S() as db:
        for i in range(n):
            day = local_now().date() - timedelta(days=7 * (1 + i % 4))
            created = utcnow() - timedelta(days=7 * (1 + i % 4)) + timedelta(minutes=i)
            t = Ticket(number=f"A-{i:03d}", seq=i + 1, day=day, student_id=1 + i % 6, service_id=env.s1,
                       status=TicketStatus.done if i % 5 else TicketStatus.no_show, qr_token=f"q{i}",
                       created_at=created, called_at=created + timedelta(minutes=10),
                       serving_at=created + timedelta(minutes=11), finished_at=created + timedelta(minutes=16),
                       ahead_at_booking=2, open_counters_at_booking=1, predicted_wait_min=8, served_by=1)
            db.add(t)
            db.flush()
            if i % 5:
                db.add(Rating(ticket_id=t.id, stars=4, sentiment="positive", topics=["الموظف"]))
        db.commit()


def test_stats_overview_staff_export(env):
    _history(env)
    sup = env.h(staff_name="مشرف")
    f = (local_now().date() - timedelta(days=40)).isoformat()
    o = env.client.get(f"/stats/overview?date_from={f}", headers=sup).json()
    assert o["total"] == 40 and o["avg_wait_minutes"] == 10.0 and o["avg_service_minutes"] == 5.0
    assert o["no_show_rate"] == 0.2 and o["avg_rating"] == 4.0 and o["wait_prediction_mae"] == 2.0
    assert env.client.get(f"/stats/staff?date_from={f}", headers=sup).json()[0]["served"] == 32
    x = env.client.get(f"/stats/export.xlsx?date_from={f}", headers=sup)
    assert x.status_code == 200 and x.content[:2] == b"PK"
    assert env.client.get("/stats/overview", headers=env.h(staff_name="موظف أ")).status_code == 403
    ins = env.client.get(f"/ai/ratings-insights?date_from={f}", headers=sup).json()
    assert ins["topics"] == {"الموظف": 32}


def test_forecast(env):
    _history(env)
    fc = env.client.get(f"/ai/forecast?department_id={env.dept}&weeks=4", headers=env.h(staff_name="مشرف")).json()
    assert fc["history_tickets"] == 40 and fc["avg_service_minutes"] == 5.0
    today = fc["days"][0]
    assert today["expected_total"] == 10.0 and today["hours"][0]["recommended_counters"] >= 1


def test_assistant_arabic(env):
    c = env.client
    r = c.post("/ai/assistant", json={"question": "ايه الورق المطلوب لأثبات القيد؟"}).json()
    assert r["matched"]["name"] == "إثبات قيد" and "صورة البطاقة" in r["answer"]
    r = c.post("/ai/assistant", json={"question": "فاتني الدور اعمل ايه"}).json()
    assert r["matched"]["type"] == "faq" and "آخر الطابور" in r["answer"]
    r = c.post("/ai/assistant", json={"question": "كم سعر البيتزا"}).json()
    assert r["matched"] is None


def test_sentiment():
    assert sentiment.analyze("خدمة ممتازة وسريعة شكرا")["label"] == "positive"
    assert sentiment.analyze("مش كويس خالص والزحمه وحشه")["label"] == "negative"
    assert sentiment.analyze("مش وحش")["label"] == "positive"
    assert sentiment.analyze("", stars=1)["label"] == "negative"


def test_wait_model_beats_rule_on_synthetic(tmp_path, monkeypatch):
    monkeypatch.setattr(wait_model.settings, "model_dir", str(tmp_path))
    rows = simulate(days=90)
    X, y = [r[:6] for r in rows], [r[6] for r in rows]
    res = wait_model.train(X, y)
    assert res["trained"] and res["mae_minutes"] < res["baseline_mae_minutes"] and res["used"]
    assert (tmp_path / "wait_model.joblib").exists()
    assert wait_model.train(X[:10], y[:10])["trained"] is False


def test_wait_estimate_uses_model_when_available(env, tmp_path, monkeypatch):
    monkeypatch.setattr(wait_model.settings, "model_dir", str(tmp_path))
    assert env.client.get(f"/ai/wait-estimate?service_id={env.s1}").json()["method"] == "rule"
    rows = simulate(days=60)
    wait_model.train([r[:6] for r in rows], [r[6] for r in rows])
    for code in ("101", "102"):
        env.client.post("/tickets", json={"service_id": env.s1}, headers=env.h(student_code=code))
    assert env.client.get(f"/ai/wait-estimate?service_id={env.s1}").json()["method"] == "ml"
    r = env.client.post("/ai/wait-model/train", headers=env.h(staff_name="أدمن")).json()
    assert r["trained"] is False  # بيانات حقيقية غير كافية بعد
