import io

import numpy as np
import openpyxl
from PIL import Image


def png_bytes(sharp=True, size=(900, 700)):
    rng = np.random.default_rng(0)
    arr = rng.integers(0, 255, (size[1], size[0]), dtype=np.uint8) if sharp else np.full((size[1], size[0]), 128, np.uint8)
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, format="PNG")
    return buf.getvalue()


def test_admin_catalog_crud(env):
    c, adm, sup = env.client, env.h(staff_name="أدمن"), env.h(staff_name="مشرف")
    d = c.post("/admin/departments", json={"name": "الدراسات العليا"}, headers=adm).json()
    assert c.post("/admin/departments", json={"name": "x2"}, headers=sup).status_code == 403  # المشرف لا ينشئ أقسام
    s = c.post("/admin/services", json={"department_id": d["id"], "name": "قيد دراسات عليا", "prefix": "G",
                                         "required_documents": [{"name": "شهادة التخرج"}]}, headers=sup)
    assert s.status_code == 201 and s.json()["required_documents"][0]["name"] == "شهادة التخرج"
    assert c.post("/admin/services", json={"department_id": d["id"], "name": "x", "prefix": "g1"},
                  headers=sup).status_code == 422
    bad = c.post("/admin/counters", json={"department_id": d["id"], "name": "ش", "service_ids": [env.s1]},
                 headers=sup)
    assert bad.status_code == 422  # خدمة من قسم آخر
    cn = c.post("/admin/counters", json={"department_id": d["id"], "name": "شباك 1", "service_ids": [s.json()["id"]]},
                headers=sup)
    assert cn.status_code == 201
    assert c.put(f"/admin/departments/{d['id']}/hours", json=[{"weekday": 0, "opens": "14:00", "closes": "09:00"}],
                 headers=sup).status_code == 422
    assert c.put(f"/admin/departments/{d['id']}/hours", json=[{"weekday": 0, "opens": "09:00", "closes": "14:00"}],
                 headers=sup).status_code == 204
    assert c.post("/admin/holidays", json={"day": "2027-01-07", "reason": "عيد الميلاد"}, headers=sup).status_code == 201
    logs = c.get("/admin/audit", headers=adm).json()
    assert {"create"} <= {x["action"] for x in logs}


def test_import_staff_and_students_xlsx(env):
    c, adm = env.client, env.h(staff_name="أدمن")
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["الاسم", "الرقم القومي", "الكود", "القسم", "الدور"])
    ws.append(["موظف مستورد", "28004089966237", "E9", "شؤون الطلاب", "مشرف"])
    ws.append(["بدون رقم", "123", "E8", "شؤون الطلاب", "موظف"])
    buf = io.BytesIO()
    wb.save(buf)
    files = {"file": ("staff.xlsx", buf.getvalue())}
    r = c.post("/admin/staff/import", files=files, headers=adm).json()
    assert r["new"] == 1 and r["skipped_rows"] == [3]
    assert c.post("/admin/staff/import", files=files, headers=adm).json()["updated"] == 1
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["م", "الكود", "الاسم", "حالة القيد", "رقم البطاقة"])
    ws.append([1, "900", "طالب جديد", "مستجد", "30701011600011"])
    buf = io.BytesIO()
    wb.save(buf)
    r = c.post("/admin/students/import?year=2", files={"file": ("s.xlsx", buf.getvalue())}, headers=adm).json()
    assert r["new"] == 1
    assert c.post("/admin/staff/import", files={"file": ("x.xlsx", b"not excel")}, headers=adm).status_code == 400


def test_deactivate_user_kicks_sessions(env):
    c = env.client
    h = env.h(student_code="101")
    uid = env.user(student_code="101").id
    assert c.patch(f"/admin/users/{uid}/active?active=false", headers=env.h(staff_name="أدمن")).status_code == 200
    assert c.get("/auth/me", headers=h).status_code == 401


def test_request_documents_review_flow(env):
    c, st, staff = env.client, env.h(student_code="101"), env.h(staff_name="موظف أ")
    r = c.post("/requests", json={"service_id": env.s1, "note": "عاوز إثبات قيد للجيش"}, headers=st).json()
    assert r["missing_documents"] == ["صورة البطاقة"]
    rid = r["id"]
    # نوع ممنوع (حتى لو الاسم .png)
    bad = c.post(f"/requests/{rid}/documents", files={"file": ("x.png", b"MZ fake exe")}, headers=st)
    assert bad.status_code == 415
    # مستند من خدمة أخرى
    assert c.post(f"/requests/{rid}/documents", files={"file": ("a.png", png_bytes())},
                  data={"required_document_id": "999"}, headers=st).status_code == 422
    with env.S() as db:
        from app.models import RequiredDocument
        rd = db.query(RequiredDocument).filter_by(service_id=env.s1, name="صورة البطاقة").one().id
    blurry = c.post(f"/requests/{rid}/documents", files={"file": ("id.png", png_bytes(sharp=False))},
                    data={"required_document_id": str(rd)}, headers=st).json()
    assert blurry["quality"]["ok"] is False and "الصورة غير واضحة (مهزوزة)" in blurry["quality"]["issues"]
    # الموظف يرفض بسبب → الطلب يحتاج تعديل
    assert c.patch(f"/documents/{blurry['id']}", json={"status": "rejected"}, headers=staff).status_code == 422
    c.patch(f"/documents/{blurry['id']}", json={"status": "rejected", "reason": "غير واضحة"}, headers=staff)
    assert c.get(f"/requests/{rid}", headers=st).json()["status"] == "needs_changes"
    good = c.post(f"/requests/{rid}/documents", files={"file": ("id.png", png_bytes())},
                  data={"required_document_id": str(rd)}, headers=st).json()
    assert good["quality"]["ok"] is True
    assert c.get(f"/documents/{good['id']}/file", headers=st).content[:4] == b"\x89PNG"
    assert c.get(f"/documents/{good['id']}/file", headers=env.h(student_code="102")).status_code == 404
    # انتقالات الحالة
    assert c.patch(f"/requests/{rid}", json={"status": "delivered"}, headers=staff).status_code == 409
    assert c.patch(f"/requests/{rid}", json={"status": "under_review"}, headers=staff).status_code == 200
    assert c.patch(f"/requests/{rid}", json={"status": "ready", "staff_note": "استلم من شباك 1"},
                   headers=staff).json()["status"] == "ready"
    assert c.patch(f"/requests/{rid}", json={"status": "delivered"}, headers=staff).status_code == 200
    assert c.get(f"/requests/{rid}", headers=env.h(staff_name="موظف خزينة")).status_code == 403
    notes = c.get("/notifications", headers=st).json()
    assert any("جاهز للاستلام" in n["body"] for n in notes)
    assert c.post("/notifications/read-all", headers=st).status_code == 204
    assert c.get("/notifications?unread=true", headers=st).json() == []


def test_upload_size_limit(env, monkeypatch):
    monkeypatch.setattr("app.routers.requests.settings.max_upload_mb", 0)
    st = env.h(student_code="101")
    rid = env.client.post("/requests", json={"service_id": env.s1}, headers=st).json()["id"]
    r = env.client.post(f"/requests/{rid}/documents", files={"file": ("a.png", png_bytes())}, headers=st)
    assert r.status_code == 413
