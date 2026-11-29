"""اختبارات مطابقة الشاشات: كل اختبار = شاشة من تصميم Figma، وكل assert = ميزة ظاهرة فيها.
الأسماء بنفس ترتيب ملف docs/SCREENS-MATRIX.md."""
from datetime import timedelta

import jwt

from app.config import settings
from app.models import Counter, Department, Notification, Service, Staff, Student, Ticket, hash_nid
from app.timeutil import local_now
from tests.conftest import PW
from tests.test_admin_requests import png_bytes

TOMORROW = (local_now().date() + timedelta(days=1)).isoformat()


def H(env, **kw):
    return env.h(**kw)


def book(env, code, service, **extra):
    return env.client.post("/tickets", json={"service_id": service, **extra}, headers=H(env, student_code=code))


def open_c(env, name, staff):
    cid = env.counter(name)
    assert env.client.post(f"/counters/{cid}/open", headers=H(env, staff_name=staff)).status_code == 200
    return cid


def set_service(env, sid, **vals):
    with env.S() as db:
        db.query(Service).filter_by(id=sid).update(vals)
        db.commit()


def kinds(env, code=None, staff=None):
    uid = env.user(student_code=code).id if code else env.user(staff_name=staff).id
    with env.S() as db:
        return [n.kind for n in db.query(Notification).filter_by(user_id=uid)]


# ============================================================ الصفحة الرئيسية
def test_s01_landing_summary(env):
    """الرئيسية: «15 شباكًا متاح الآن» + متوسط الانتظار العام."""
    open_c(env, "شباك 1", "موظف أ")
    s = env.client.get("/catalog/summary").json()
    assert s["open_counters"] == 1 and "avg_wait_minutes" in s


# ============================================================ الدخول والتسجيل
def test_s03_login_nid_or_email_and_remember(env):
    """تسجيل الدخول: الرقم القومي أو البريد + «تذكر تسجيل دخولي»."""
    c = env.client
    c.post("/auth/student/register", json={"code": "101", "national_id": "30604241600001", "password": PW,
                                           "email": "Student@Mans.edu.eg", "accept_terms": True})
    assert c.post("/auth/login", json={"identifier": "30604241600001", "password": PW}).status_code == 200
    r = c.post("/auth/login", json={"identifier": "student@mans.edu.eg", "password": PW, "remember": True})
    assert r.status_code == 200
    data = jwt.decode(r.json()["refresh_token"], options={"verify_signature": False})
    assert (data["exp"] - data["iat"]) / 86400 == 30
    assert c.post("/auth/login", json={"identifier": "x@y.com", "password": PW}).status_code == 401
    assert c.post("/auth/login", json={"identifier": "123", "password": PW}).status_code == 422


def test_s04_register_student_form(env):
    """إنشاء حساب طالب: الاسم، الرقم القومي، البريد، القسم، الفرقة، تأكيد كلمة المرور، الموافقة على الشروط."""
    c = env.client
    body = {"full_name": "طالب 1", "code": "101", "national_id": "30604241600001", "email": "s1@mans.edu.eg",
            "division": "تكنولوجيا التعليم والحاسب الآلي", "academic_year": 1, "password": PW,
            "confirm_password": PW, "accept_terms": True}
    assert c.post("/auth/student/register", json={**body, "confirm_password": "Other1234"}).status_code == 422
    assert c.post("/auth/student/register", json={**body, "accept_terms": False}).status_code == 422
    assert c.post("/auth/student/register", json={**body, "academic_year": 3}).status_code == 400
    assert c.post("/auth/student/register", json=body).status_code == 201
    with env.S() as db:
        assert db.query(Student).filter_by(code="101").one().division == "تكنولوجيا التعليم والحاسب الآلي"


def test_s05_register_staff_roster_or_pending(env):
    """إنشاء حساب موظف: من الكشف يُفعَّل فورًا، ومن خارجه ينتظر اعتماد الأدمن."""
    c = env.client
    with env.S() as db:
        db.add(Staff(full_name="موظف كشف", nid_hash=hash_nid("28004089966237"), nid_last4="6237", job_code="58249",
                     department_id=env.dept))
        db.commit()
    base = {"full_name": "موظف كشف تجربة", "job_code": "58249", "email": "emp@mans.edu.eg", "password": PW,
            "confirm_password": PW, "accept_terms": True, "job_title": "أخصائي شؤون طلاب"}
    assert c.post("/auth/staff/register", json={**base, "national_id": "28004089966237",
                                                "job_code": "000"}).status_code == 400
    r = c.post("/auth/staff/register", json={**base, "national_id": "28004089966237"}).json()
    assert r["status"] == "active" and r["access_token"]
    p = c.post("/auth/staff/register", json={**base, "national_id": "28104089966238", "email": "new@mans.edu.eg",
                                             "department_id": env.dept}).json()
    assert p["status"] == "pending_approval"
    login = {"identifier": "new@mans.edu.eg", "password": PW}
    assert c.post("/auth/login", json=login).status_code == 403  # في انتظار الاعتماد
    adm = H(env, staff_name="أدمن")
    pend = c.get("/admin/staff?pending=true", headers=adm).json()
    assert len(pend) == 1
    assert c.post(f"/admin/staff/{pend[0]['id']}/approve", headers=adm).json()["is_approved"] is True
    assert c.post("/auth/login", json=login).status_code == 200


def test_s06_reset_password_logs_out_everywhere(env, monkeypatch):
    """تعيين كلمة مرور جديدة + «تسجيل الخروج من جميع الأجهزة»."""
    sent = {}
    monkeypatch.setattr("app.routers.auth.send_email", lambda to, s, b: sent.update(b=b))
    c = env.client
    tok = c.post("/auth/student/register", json={"code": "101", "national_id": "30604241600001", "password": PW,
                                                 "email": "r@t.eg", "accept_terms": True}).json()
    c.post("/auth/password/forgot", json={"national_id": "30604241600001"})
    c.post("/auth/password/reset", json={"token": sent["b"].split("token=")[1].strip(), "new_password": "NewPass99"})
    assert c.get("/auth/me", headers={"Authorization": f"Bearer {tok['access_token']}"}).status_code == 401


# ============================================================ الحجز: الخطوة 1
def test_s07_step1_choose_service(env):
    """حدد الخدمة: بطاقات الأقسام (الحالة، الانتظار، الرسوم، الشبابيك، التصنيفات) + البحث."""
    set_service(env, env.s1, category="الشهادات", fee=50, payment_note="إلكتروني (ميزة/فيزا)")
    deps = env.client.get("/catalog/departments").json()
    d = next(x for x in deps if x["id"] == env.dept)
    assert d["status"] in ("instant", "fast", "available", "high", "closed") and "congestion_percent" in d
    s = next(x for x in d["services"] if x["id"] == env.s1)
    assert s["fee"] == 50 and s["counters"] == ["شباك 1"] and s["estimated_range"] == [0, 0]
    assert d["categories"] == ["الشهادات"]
    found = env.client.get("/catalog/departments?q=اثبات").json()
    assert [x["name"] for x in found[0]["services"]] == ["إثبات قيد"]


# ============================================================ الحجز: الخطوة 2
def test_s08_step2_documents_and_conditions(env):
    """المستندات والشروط: شروط القبول بتحقق تلقائي + المستندات (إلزامي/اختياري) + «تم استيفاء 1 من 2»."""
    st = H(env, student_code="101")
    set_service(env, env.s1, conditions=[
        {"type": "enrolled", "label": "سريان القيد الأكاديمي"},
        {"type": "years", "years": [4], "label": "طلاب الفرقة الرابعة فقط"},
        {"type": "manual", "label": "إحضار أصول المستندات"}])
    e = env.client.get(f"/catalog/services/{env.s1}/eligibility", headers=st).json()
    assert e["eligible"] is False
    assert [x["status"] for x in e["conditions"]] == ["verified", "failed", "manual"]
    assert env.client.post("/requests", json={"service_id": env.s1}, headers=st).status_code == 409
    assert book(env, "101", env.s1).status_code == 409
    set_service(env, env.s1, conditions=[{"type": "years", "years": [1], "label": "الفرقة الأولى"}])
    r = env.client.post("/requests", json={"service_id": env.s1}, headers=st).json()
    docs = env.client.get(f"/catalog/services/{env.s1}").json()["required_documents"]
    assert [d["is_mandatory"] for d in docs] == [True, False] and r["missing_documents"] == ["صورة البطاقة"]
    up = env.client.post(f"/requests/{r['id']}/documents", files={"file": ("id.png", png_bytes())},
                         data={"required_document_id": str(docs[0]["id"])}, headers=st)
    assert up.status_code == 201 and up.json()["quality"]["ok"] is True
    assert env.client.get(f"/requests/{r['id']}", headers=st).json()["missing_documents"] == []


# ============================================================ الحجز: الخطوة 3
def test_s09_step3_congestion_days_slots_and_appointment(env):
    """الموعد والشباك: مؤشر الازدحام، اختيار اليوم والفترة (الموصى بها)، الحجز المسبق، امتلاء الفترة."""
    live = env.client.get(f"/catalog/departments/{env.dept}/live").json()
    assert {"congestion_percent", "waiting", "active_counters", "total_counters", "avg_service_minutes"} <= set(live)
    days = env.client.get(f"/catalog/services/{env.s1}/days").json()
    assert len(days) == 7 and days[1]["available_slots"] > 0
    slots = env.client.get(f"/catalog/services/{env.s1}/slots?date={TOMORROW}").json()
    first = slots[0]
    assert first["start"] == "09:00" and first["capacity"] == 3 and sum(s["recommended"] for s in slots) == 1
    for code in ("101", "102", "103"):
        r = book(env, code, env.s1, slot_date=TOMORROW, slot_time="09:00")
        assert r.status_code == 201 and r.json()["scheduled_for"]
    assert book(env, "104", env.s1, slot_date=TOMORROW, slot_time="09:00").status_code == 409  # الفترة اكتملت
    assert book(env, "104", env.s1, slot_date=TOMORROW, slot_time="09:07").status_code == 409  # فترة غير موجودة
    # صاحب الموعد لا يُستدعى اليوم
    cid = open_c(env, "شباك 1", "موظف أ")
    assert env.client.post(f"/counters/{cid}/call-next", headers=H(env, staff_name="موظف أ")).json() is None


def test_s09_step3_counter_choice_and_smart_routing(env):
    """الشبابيك المتاحة للمعاملة + «توجيه ذكي لأسرع شباك» + اختيار شباك بعينه."""
    open_c(env, "شباك 1", "موظف أ")
    c2 = open_c(env, "شباك 2", "موظف ب")
    rows = env.client.get(f"/catalog/services/{env.s2}/counters").json()
    assert [r["name"] for r in rows] == ["شباك 1", "شباك 2"] and sum(r["recommended"] for r in rows) == 1
    assert rows[0]["operator"] == "موظف أ" and rows[0]["status"] == "available"
    t = book(env, "104", env.s2, counter_id=c2).json()
    assert t["counter_name"] == "شباك 2"
    assert book(env, "105", env.s2, counter_id=env.counter("شباك الخزينة")).status_code == 422
    c1 = env.counter("شباك 1")
    assert env.client.post(f"/counters/{c1}/call-next", headers=H(env, staff_name="موظف أ")).json() is None
    assert env.client.post(f"/counters/{c2}/call-next", headers=H(env, staff_name="موظف ب")).json()["id"] == t["id"]


# ============================================================ الحجز: الخطوة 4 + المتابعة الحية
def test_s10_step4_smart_ticket_and_live_tracking(env):
    """تذكرتك الذكية: الرقم، المرجع SCQ، الوقت المتوقع (5-7 د)، الشباك، ترتيبك، QR، الصلاحية، المتابعة الحية."""
    for code in ("101", "102", "103"):
        book(env, code, env.s1)
    t = env.client.get("/tickets/current", headers=H(env, student_code="103")).json()
    assert t["ref"].startswith("SCQ-") and t["number"] == "A-003" and t["position"] == 2
    assert t["estimated_range"] == [8, 12] and t["qr_token"] and t["valid_until"]
    cid = open_c(env, "شباك 1", "موظف أ")
    env.client.post(f"/counters/{cid}/call-next", headers=H(env, staff_name="موظف أ"))
    lv = env.client.get(f"/tickets/{t['id']}/live", headers=H(env, student_code="103")).json()
    assert lv["now_serving"] == [{"counter": "شباك 1", "number": "A-001", "status": "called"}]
    assert lv["next_number"] == "A-002" and lv["previous_number"] == "A-002" and lv["position"] == 1
    assert lv["progress_percent"] == 50


# ============================================================ بوابة الطالب
def test_s11_student_home_arrival_and_feedback(env):
    """بوابة الطالب: الحجز النشط، «تأكيد الوصول للصالة»، إلغاء الحجز، صندوق الشكاوى والمقترحات."""
    with env.S() as db:
        db.query(Department).filter_by(id=env.dept).update({"checkin_code": "HALL-1", "location": "الدور الأرضي"})
        db.commit()
    st = H(env, student_code="101")
    t = book(env, "101", env.s1).json()
    assert env.client.post(f"/tickets/{t['id']}/arrive", json={"code": "bad"}, headers=st).status_code == 400
    assert env.client.post(f"/tickets/{t['id']}/arrive", json={"code": "HALL-1"}, headers=st).json()["arrived"]
    cid = open_c(env, "شباك 1", "موظف أ")
    q = env.client.get(f"/counters/{cid}/queue", headers=H(env, staff_name="موظف أ")).json()
    assert q[0]["arrived"] is True  # الموظف يرى أن الطالب في الصالة
    assert env.client.post(f"/tickets/{t['id']}/cancel", headers=st).json()["status"] == "cancelled"
    assert env.client.post("/feedback", json={"kind": "complaint", "department_id": env.dept,
                                              "details": "الزحمة وحشة جدا والانتظار طويل"}, headers=st).status_code == 201
    fb = env.client.get("/feedback", headers=H(env, staff_name="مشرف")).json()
    assert fb[0]["sentiment"] == "negative" and "الانتظار" in fb[0]["topics"]
    assert env.client.get("/feedback", headers=st).status_code == 403


def test_s12_student_profile_from_nid_and_prefs(env):
    """ملف الطالب: بيانات من الرقم القومي (الميلاد/المحافظة) بدون كشفه، الهاتف، تنبيهات «دورك قرّب»."""
    with env.S() as db:
        db.query(Student).filter_by(code="102").update({"birth_date": local_now().date().replace(year=2006, month=4, day=24),
                                                       "governorate": "الغربية"})
        db.commit()
    st = H(env, student_code="102")
    p = env.client.get("/profile", headers=st).json()
    assert p["national_id_masked"].endswith("0002") and p["governorate"] == "الغربية" and p["birth_date"] == "2006-04-24"
    assert "30604241600002" not in str(p)
    assert env.client.patch("/profile", json={"phone": "123"}, headers=st).status_code == 422
    p = env.client.patch("/profile", json={"phone": "01012345678", "prefs": {"near_turn": False}}, headers=st).json()
    assert p["phone"] == "01012345678" and p["prefs"]["near_turn"] is False
    book(env, "101", env.s1)
    book(env, "102", env.s1)
    cid = open_c(env, "شباك 1", "موظف أ")
    env.client.post(f"/counters/{cid}/call-next", headers=H(env, staff_name="موظف أ"))
    assert "near" not in kinds(env, "102")  # احترم تفضيل الطالب


# ============================================================ لوحة الموظف
def test_s13_staff_home_kpis_and_pause(env):
    """الرئيسية للموظف: المنتظرون (+خلال 15 دقيقة)، متوسط الانتظار، المنجز من المستهدف، إيقاف مؤقت."""
    staff = H(env, staff_name="موظف أ")
    cid = open_c(env, "شباك 1", "موظف أ")
    book(env, "101", env.s1)
    book(env, "102", env.s1)
    d = env.client.get("/stats/today", headers=staff).json()
    assert d["waiting_now"] == 2 and d["joined_last_15m"] == 2 and d["daily_target"] == 40 and d["scope"] == "شباك 1"
    assert env.client.post(f"/counters/{cid}/pause", headers=staff).json()["is_paused"] is True
    assert env.client.post(f"/counters/{cid}/call-next", headers=staff).status_code == 409
    assert env.client.get(f"/catalog/services/{env.s1}").json()["open_counters"] == 0
    env.client.post(f"/counters/{cid}/resume", headers=staff)
    assert env.client.post(f"/counters/{cid}/call-next", headers=staff).json()["number"] == "A-001"


def test_s14_staff_queue_management(env):
    """إدارة الطابور: فلاتر، بحث (اسم/كود/رقم قومي/تذكرة)، نداء فوري، أولوية، تحويل لشباك، غياب بمهلة وعدد نداءات."""
    a, b = H(env, staff_name="موظف أ"), H(env, staff_name="موظف ب")
    for code in ("101", "102", "103"):
        book(env, code, env.s2)
    cid = open_c(env, "شباك 1", "موظف أ")
    c2 = open_c(env, "شباك 2", "موظف ب")
    q = env.client.get(f"/counters/{cid}/queue", headers=a).json()
    assert [r["number"] for r in q] == ["B-001", "B-002", "B-003"]
    assert env.client.get(f"/counters/{cid}/queue?q=طالب 2", headers=a).json()[0]["number"] == "B-002"
    assert env.client.get(f"/counters/{cid}/queue?q=30604241600003", headers=a).json()[0]["number"] == "B-003"
    assert env.client.get(f"/counters/{cid}/queue?filter=bad", headers=a).status_code == 422
    third = q[2]["id"]
    r = env.client.post(f"/counters/{cid}/call/{third}", headers=a).json()  # نداء فوري خارج الترتيب
    assert r["number"] == "B-003" and r["call_count"] == 1 and r["grace_deadline"]
    r = env.client.post(f"/tickets/{third}/recall", headers=a).json()
    assert r["call_count"] == 2
    assert env.client.get(f"/counters/{cid}/queue?filter=absent", headers=a).json()[0]["id"] == third
    assert env.client.post(f"/tickets/{q[1]['id']}/priority", headers=a).status_code == 200
    assert [x["number"] for x in env.client.get(f"/counters/{cid}/queue?filter=priority", headers=a).json()] == ["B-002"]
    t = env.client.post(f"/tickets/{third}/transfer", json={"counter_id": c2}, headers=a).json()
    assert t["status"] == "waiting" and t["counter_name"] == "شباك 2" and t["transferred"] is True
    assert "transfer" in kinds(env, staff="موظف ب")  # «إشعار عند تحويل تذكرة إلى شباكك»
    # الأولوية تسبق الجميع، والمحوَّلة تحتفظ بأقدميتها في طابور شباك 2
    assert env.client.post(f"/counters/{c2}/call-next", headers=b).json()["number"] == "B-002"
    assert third in [x["id"] for x in env.client.get(f"/counters/{c2}/queue", headers=b).json()]
    assert third not in [x["id"] for x in env.client.get(f"/counters/{cid}/queue", headers=a).json()]


def test_s15_requests_documents_review(env):
    """فحص وتدقيق الطلبات: بطاقات العدد، التدقيق الاستباقي لأول 3 تذاكر، الرسوم والسداد، اعتماد المستندات."""
    set_service(env, env.s1, fee=50)
    st, staff = H(env, student_code="101"), H(env, staff_name="موظف أ")
    r = env.client.post("/requests", json={"service_id": env.s1}, headers=st).json()
    assert r["payment_status"] == "unpaid" and r["fee"] == 50
    t = book(env, "101", env.s1).json()
    cid = open_c(env, "شباك 1", "موظف أ")
    up = env.client.get(f"/requests/upcoming?counter_id={cid}", headers=staff).json()
    assert up[0]["ticket"] == t["number"] and up[0]["ready"] is False
    assert "ناقص: صورة البطاقة" in up[0]["issues"] and "الرسوم غير مسددة" in up[0]["issues"]
    s = env.client.get("/requests/summary", headers=staff).json()
    assert s == {"today_incoming": 1, "complete": 0, "under_review": 0, "needs_completion": 1}
    with env.S() as db:
        rd = db.query(Service).get(env.s1).required_documents[0].id
    env.client.post(f"/requests/{r['id']}/documents", files={"file": ("id.png", png_bytes())},
                    data={"required_document_id": str(rd)}, headers=st)
    env.client.patch(f"/requests/{r['id']}/payment", json={"status": "paid_electronic", "ref": "992381"}, headers=staff)
    assert env.client.get(f"/counters/{cid}/queue", headers=staff).json()[0]["payment_status"] == "paid_electronic"
    assert env.client.get(f"/requests?q={t['number']}", headers=staff).json()[0]["id"] == r["id"]
    done = env.client.post(f"/requests/{r['id']}/approve-documents", headers=staff).json()
    assert done["status"] == "ready" and all(d["status"] == "accepted" for d in done["documents"])
    assert env.client.get(f"/requests/upcoming?counter_id={cid}", headers=staff).json()[0]["ready"] is True


def _serve_some(env):
    staff = H(env, staff_name="موظف أ")
    cid = open_c(env, "شباك 1", "موظف أ")
    for code in ("101", "102", "103"):
        book(env, code, env.s1)
    for i in range(3):
        t = env.client.post(f"/counters/{cid}/call-next", headers=staff).json()
        if i == 2:
            env.client.post(f"/tickets/{t['id']}/absent", headers=staff)  # يرجع للطابور
            t = env.client.post(f"/counters/{cid}/call-next", headers=staff).json()
            env.client.post(f"/tickets/{t['id']}/absent", headers=staff)  # غياب نهائي
            continue
        env.client.post(f"/tickets/{t['id']}/serve", json={}, headers=staff)
        env.client.post(f"/tickets/{t['id']}/finish", json={}, headers=staff)
        code = "101" if i == 0 else "102"
        env.client.post(f"/tickets/{t['id']}/rating", json={"stars": 5, "comment": "سريع وممتاز"},
                        headers=H(env, student_code=code))
    return staff, cid


def test_s16_counter_performance(env):
    """أداء الشباك ومؤشرات الكفاءة: المنجز، زمن المعاملة، الالتزام بالنداء، رضا الطلاب، الأسرع/الأطول، توزيع الخدمات."""
    staff, cid = _serve_some(env)
    d = env.client.get(f"/stats/today?counter_id={cid}", headers=staff).json()
    assert d["done_today"] == 2 and d["no_shows"] == 1 and d["attendance_percent"] == 67
    assert d["call_compliance_percent"] == 100 and d["rating"]["avg"] == 5.0 and d["rating"]["count"] == 2
    assert d["rating"]["latest"][0]["academic_year"] == 1 and d["fastest_minutes"] is not None
    assert d["top_services"] == [{"name": "إثبات قيد", "count": 2, "percent": 100}] and d["hourly"]


def test_s17_daily_quick_stats_and_pdf(env):
    """إحصائية سريعة للأداء اليومي: الفترات، متوقع الانتهاء، توصية النظام، تصدير ملخص اليوم PDF."""
    staff, cid = _serve_some(env)
    d = env.client.get("/stats/today", headers=staff).json()
    assert set(d["periods"]) == {"morning", "afternoon"} and d["expected_clear_minutes"] == 0
    assert "الغياب" in d["recommendation"]  # الحضور 67% < 85%
    pdf = env.client.get("/stats/today/export.pdf", headers=staff)
    assert pdf.status_code == 200 and pdf.content[:4] == b"%PDF"


def test_s18_help_and_technical_support(env):
    """المساعدة والدعم الفني: بلاغ بتعرّف تلقائي على الشباك + الأولوية + متابعة الأدمن. والمساعد الذكي للطلاب."""
    staff = H(env, staff_name="موظف أ")
    cid = open_c(env, "شباك 1", "موظف أ")
    r = env.client.post("/support/tickets", json={"category": "شاشة العرض", "priority": "urgent",
                                                  "description": "شاشة النداء متوقفة"}, headers=staff).json()
    assert r["counter_id"] == cid and r["status"] == "open"
    assert env.client.post("/support/tickets", json={"category": "x", "priority": "critical"},
                           headers=staff).status_code == 422
    assert env.client.post("/support/tickets", json={"category": "شبكة"},
                           headers=H(env, student_code="101")).status_code == 403
    adm = H(env, staff_name="أدمن")
    assert env.client.patch(f"/support/tickets/{r['id']}?status=resolved", headers=adm).json()["status"] == "resolved"
    assert env.client.get("/support/tickets", headers=staff).json()[0]["status"] == "resolved"
    a = env.client.post("/ai/assistant", json={"question": "فاتني الدور اعمل ايه"}).json()
    assert a["matched"]["type"] == "faq"


def test_s19_staff_profile_and_alert_prefs(env, monkeypatch):
    """ملف الموظف: الرقم الوظيفي، الإدارة، الشباك الحالي، تفضيلات التنبيه (الذروة/التحويل/تقرير اليوم)."""
    with env.S() as db:
        db.query(Staff).filter_by(full_name="موظف أ").update({"job_code": "EMP-8042", "job_title": "موظف إداري أول"})
        db.commit()
    staff = H(env, staff_name="موظف أ")
    cid = open_c(env, "شباك 1", "موظف أ")
    p = env.client.get("/profile", headers=staff).json()
    assert p["job_code"] == "EMP-8042" and p["department"] == "شؤون الطلاب" and p["current_counter"]["id"] == cid
    assert set(p["prefs"]) >= {"sound_on_call", "transfer_alert", "peak_alert", "daily_report_email"}
    assert env.client.patch("/profile", json={"prefs": {"unknown": True}}, headers=staff).status_code == 422
    monkeypatch.setattr(settings, "peak_alert_threshold", 2)
    for code in ("101", "102", "103"):
        book(env, code, env.s1)
    assert "peak" in kinds(env, staff="موظف أ")
    env.client.patch("/profile", json={"prefs": {"peak_alert": False}}, headers=staff)
    with env.S() as db:
        db.query(Ticket).delete()
        db.query(Notification).delete()
        db.commit()
    for code in ("104", "105", "106"):
        book(env, code, env.s1)
    assert "peak" not in kinds(env, staff="موظف أ")


def test_s20_display_screen_privacy(env):
    """شاشة العرض: أرقام فقط بلا أسماء، وتتحدث فورًا."""
    book(env, "101", env.s1)
    cid = open_c(env, "شباك 1", "موظف أ")
    env.client.post(f"/counters/{cid}/call-next", headers=H(env, staff_name="موظف أ"))
    d = env.client.get(f"/display/departments/{env.dept}").json()
    assert d["counters"][0] == {"name": "شباك 1", "is_open": True, "current": "A-001", "status": "called"}
    assert "طالب" not in str(d)
    with env.S() as db:
        assert db.query(Counter).count() == 3
