"""تكامل قراءة المستندات مع مسار الرفع والتدقيق الاستباقي في الباك إند."""
import os

import pytest
from scq_ai import ocr

from app.models import RequiredDocument, Student, User, hash_nid
from app.security import hash_password
from tests.conftest import PW

pytestmark = pytest.mark.skipif(not ocr.available(), reason="Tesseract غير مثبّت")
FX = os.path.join(os.path.dirname(__file__), "..", "..", "ai", "tests", "fixtures")


def load(name):
    return open(os.path.join(FX, name), "rb").read()


def test_upload_flow_runs_ocr_and_flags_in_proactive_check(env):
    with env.S() as db:
        st = Student(code="777", full_name="طالب البطاقة", academic_year=1, nid_hash=hash_nid("30503131285319"),
                     nid_last4="5319")
        db.add(st)
        db.flush()
        db.add(User(nid_hash=st.nid_hash, password_hash=hash_password(PW), role="student", student_id=st.id))
        db.commit()
        rd = db.query(RequiredDocument).filter_by(service_id=env.s1, name="صورة البطاقة").one().id
    c = env.client
    for code, expect in (("777", "match"), ("101", "mismatch")):
        h = env.h(student_code=code)
        rid = c.post("/requests", json={"service_id": env.s1}, headers=h).json()["id"]
        d = c.post(f"/requests/{rid}/documents", files={"file": ("id.jpg", load("id_clean.jpg"))},
                   data={"required_document_id": str(rd)}, headers=h).json()
        assert d["quality"]["ocr"]["national_id"]["status"] == expect
        assert "30503131285319" not in str(d)  # الرقم القومي المقروء لا يُخزّن ولا يُرجع
    t = c.post("/tickets", json={"service_id": env.s1}, headers=env.h(student_code="101")).json()
    cid = env.counter("شباك 1")
    c.post(f"/counters/{cid}/open", headers=env.h(staff_name="موظف أ"))
    up = c.get(f"/requests/upcoming?counter_id={cid}", headers=env.h(staff_name="موظف أ")).json()
    assert up[0]["ticket"] == t["number"]
    assert any("لا يطابق بيانات الطالب" in i for i in up[0]["issues"])
