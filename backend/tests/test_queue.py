from datetime import time, timedelta

from app.models import Holiday, Notification, Ticket, TicketEvent, WorkingHour
from app.services import queue
from app.timeutil import local_now, utcnow


def book(env, code, service):
    return env.client.post("/tickets", json={"service_id": service}, headers=env.h(student_code=code))


def open_counter(env, name, staff):
    cid = env.counter(name)
    assert env.client.post(f"/counters/{cid}/open", headers=env.h(staff_name=staff)).status_code == 200
    return cid


def test_booking_numbers_position_and_single_active(env):
    r1, r2 = book(env, "101", env.s1), book(env, "102", env.s1)
    assert r1.status_code == 201 and r1.json()["number"] == "A-001" and r2.json()["number"] == "A-002"
    assert r2.json()["position"] == 1 and r1.json()["qr_token"]
    assert book(env, "101", env.s2).status_code == 409  # تذكرة نشطة واحدة
    assert book(env, "103", env.s2).json()["number"] == "B-001"  # ترقيم مستقل لكل خدمة
    cur = env.client.get("/tickets/current", headers=env.h(student_code="102")).json()
    assert cur["number"] == "A-002" and cur["position"] == 1 and cur["estimated_minutes"] == 5.0


def test_closed_department_and_holiday_and_daily_limit(env):
    with env.S() as db:
        db.add(WorkingHour(department_id=env.dept, weekday=(local_now().weekday() + 1) % 7,
                           opens=time(9), closes=time(10)))
        db.commit()
    assert book(env, "101", env.s1).status_code == 409  # خارج المواعيد
    with env.S() as db:
        db.query(WorkingHour).delete()
        db.add(Holiday(day=local_now().date(), reason="عيد"))
        db.commit()
    assert book(env, "101", env.s1).status_code == 409  # إجازة
    with env.S() as db:
        db.query(Holiday).delete()
        db.query(queue.Service).filter_by(id=env.s1).update({"daily_limit": 1})
        db.commit()
    assert book(env, "101", env.s1).status_code == 201
    assert book(env, "102", env.s1).status_code == 409  # الحد اليومي


def test_full_staff_flow_with_notifications(env):
    c = env.client
    t = book(env, "101", env.s1).json()
    book(env, "102", env.s1)
    staff = env.h(staff_name="موظف أ")
    # لا يمكن الاستدعاء قبل فتح الشباك
    assert c.post(f"/counters/{env.counter('شباك 1')}/call-next", headers=staff).status_code == 403
    cid = open_counter(env, "شباك 1", "موظف أ")
    called = c.post(f"/counters/{cid}/call-next", headers=staff).json()
    assert called["number"] == "A-001" and called["status"] == "called" and called["student_code"] == "101"
    assert c.post(f"/counters/{cid}/call-next", headers=staff).status_code == 409  # أنهِ الحالية أولًا
    assert c.post(f"/tickets/{t['id']}/serve", json={"qr_token": "wrong"}, headers=staff).status_code == 400
    assert c.post(f"/tickets/{t['id']}/serve", json={"qr_token": t["qr_token"]}, headers=staff).status_code == 200
    assert c.post(f"/tickets/{t['id']}/finish", json={"note": "تم"}, headers=staff).json()["status"] == "done"
    # موظف آخر لا يتحكم في تذكرة ليست على شباكه
    assert c.post(f"/tickets/{t['id']}/recall", headers=env.h(staff_name="موظف ب")).status_code == 403
    with env.S() as db:
        kinds = [n.kind for n in db.query(Notification).filter_by(user_id=env.user(student_code="101").id)]
        assert kinds == ["booked", "called", "done"]
        near = [n.kind for n in db.query(Notification).filter_by(user_id=env.user(student_code="102").id)]
        assert "near" in near
        assert [e.action for e in db.query(TicketEvent).filter_by(ticket_id=t["id"]).order_by(TicketEvent.id)] == \
            ["booked", "called", "serving", "done"]


def test_counter_rules(env):
    c = env.client
    cid = open_counter(env, "شباك 1", "موظف أ")
    assert c.post(f"/counters/{cid}/open", headers=env.h(staff_name="موظف ب")).status_code == 409  # مشغول
    assert c.post(f"/counters/{env.counter('شباك 2')}/open", headers=env.h(staff_name="موظف أ")).status_code == 409
    assert c.post(f"/counters/{env.counter('شباك الخزينة')}/open",
                  headers=env.h(staff_name="موظف أ")).status_code == 403  # قسم آخر
    assert c.post(f"/counters/{cid}/call-next", headers=env.h(staff_name="موظف أ")).json() is None  # طابور فاضي
    assert c.post(f"/counters/{cid}/close", headers=env.h(staff_name="موظف أ")).json()["is_open"] is False


def test_priority_order(env):
    a = book(env, "101", env.s1).json()
    b = book(env, "102", env.s1).json()
    assert env.client.post(f"/tickets/{b['id']}/priority", headers=env.h(staff_name="موظف أ")).status_code == 200
    cid = open_counter(env, "شباك 1", "موظف أ")
    assert env.client.post(f"/counters/{cid}/call-next", headers=env.h(staff_name="موظف أ")).json()["id"] == b["id"]
    assert a["id"] != b["id"]


def test_absent_requeue_then_no_show(env):
    c, staff = env.client, env.h(staff_name="موظف أ")
    t = book(env, "101", env.s1).json()
    book(env, "102", env.s1)
    cid = open_counter(env, "شباك 1", "موظف أ")
    c.post(f"/counters/{cid}/call-next", headers=staff)
    r = c.post(f"/tickets/{t['id']}/absent", headers=staff).json()
    assert r["status"] == "waiting" and r["position"] == 1  # رجع لآخر الطابور
    assert c.post(f"/counters/{cid}/call-next", headers=staff).json()["number"] == "A-002"


def test_auto_expire_grace(env):
    t = book(env, "101", env.s1).json()
    cid = open_counter(env, "شباك 1", "موظف أ")
    env.client.post(f"/counters/{cid}/call-next", headers=env.h(staff_name="موظف أ"))
    with env.S() as db:
        db.query(Ticket).filter_by(id=t["id"]).update({"called_at": utcnow() - timedelta(minutes=10),
                                                         "requeue_count": 1})
        db.commit()
        expired = queue.expire_called(db, env.dept)
        db.commit()
        assert len(expired) == 1 and db.get(Ticket, t["id"]).status.value == "no_show"


def test_transfer_keeps_seniority(env):
    c, staff = env.client, env.h(staff_name="موظف أ")
    t = book(env, "101", env.s1).json()
    later = book(env, "102", env.s2).json()
    cid = open_counter(env, "شباك 1", "موظف أ")
    c.post(f"/counters/{cid}/call-next", headers=staff)
    r = c.post(f"/tickets/{t['id']}/transfer", json={"service_id": env.s2}, headers=staff).json()
    assert r["status"] == "waiting" and r["service_id"] == env.s2 and r["position"] == 0  # قبل اللي حجز بعده
    assert later["id"]


def test_cancel_postpone_rating(env):
    c, h = env.client, env.h(student_code="101")
    t = book(env, "101", env.s1).json()
    book(env, "102", env.s1)
    assert c.post(f"/tickets/{t['id']}/postpone", headers=h).json()["position"] == 1
    assert c.post(f"/tickets/{t['id']}/postpone", headers=h).status_code == 409  # مرة واحدة
    assert c.post(f"/tickets/{t['id']}/rating", json={"stars": 5}, headers=h).status_code == 409  # لسه
    assert c.post(f"/tickets/{t['id']}/cancel", headers=env.h(student_code="102")).status_code == 404  # مش بتاعه
    assert c.post(f"/tickets/{t['id']}/cancel", headers=h).json()["status"] == "cancelled"
    # بعد الإلغاء يقدر يحجز تاني ويتقيّم بعد الخدمة
    t2 = book(env, "101", env.s1).json()
    staff = env.h(staff_name="موظف ب")
    cid = open_counter(env, "شباك 2", "موظف ب")
    with env.S() as db:  # نخلي شباك 2 يخدم A كمان
        from app.models import Counter, Service
        cn = db.get(Counter, cid)
        cn.services.append(db.get(Service, env.s1))
        db.commit()
    first = c.post(f"/counters/{cid}/call-next", headers=staff).json()
    c.post(f"/tickets/{first['id']}/serve", json={}, headers=staff)
    c.post(f"/tickets/{first['id']}/finish", json={}, headers=staff)
    owner = "102" if first["id"] != t2["id"] else "101"
    r = c.post(f"/tickets/{first['id']}/rating", json={"stars": 2, "comment": "الانتظار كان طويل والموظف مش متعاون"},
               headers=env.h(student_code=owner))
    assert r.status_code == 201 and r.json()["sentiment"] == "negative"
    assert set(r.json()["topics"]) >= {"الانتظار", "الموظف"}
    assert c.post(f"/tickets/{first['id']}/rating", json={"stars": 5},
                  headers=env.h(student_code=owner)).status_code == 409


def test_kiosk_qr_and_display(env):
    c = env.client
    body = {"code": "104", "national_id": "30604241600004", "service_id": env.s1}
    assert c.post("/kiosk/tickets", json=body, headers={"X-Kiosk-Key": "bad"}).status_code == 401
    assert c.post("/kiosk/tickets", json={**body, "national_id": "30604241600005"},
                  headers={"X-Kiosk-Key": "kiosk-test"}).status_code == 400
    t = c.post("/kiosk/tickets", json=body, headers={"X-Kiosk-Key": "kiosk-test"}).json()
    assert t["number"] == "A-001"
    staff = env.h(staff_name="موظف أ")
    assert c.get(f"/tickets/by-qr/{t['qr_token']}", headers=staff).json()["student_code"] == "104"
    assert c.get(f"/tickets/by-qr/{t['qr_token']}", headers=env.h(staff_name="موظف خزينة")).status_code == 403
    d = c.get(f"/display/departments/{env.dept}").json()
    assert d["next"] == ["A-001"] and "student" not in str(d)
    st = env.h(student_code="105")
    t5 = book(env, "105", env.s2).json()
    png = c.get(f"/tickets/{t5['id']}/qr.png", headers=st)
    assert png.status_code == 200 and png.content[:4] == b"\x89PNG"


def test_websocket_display_receives_call(env):
    book(env, "101", env.s1)
    cid = open_counter(env, "شباك 1", "موظف أ")
    with env.client.websocket_connect(f"/ws/departments/{env.dept}") as ws:
        env.client.post(f"/counters/{cid}/call-next", headers=env.h(staff_name="موظف أ"))
        msgs = [ws.receive_json() for _ in range(2)]
    assert {"type": "called", "number": "A-001", "counter": "شباك 1"} in msgs


def test_catalog_public(env):
    deps = env.client.get("/catalog/departments").json()
    s = next(x for x in deps[0]["services"] if x["id"] == env.s1)
    assert s["required_documents"][0]["name"] == "صورة البطاقة" and deps[0]["is_open_now"] is True
