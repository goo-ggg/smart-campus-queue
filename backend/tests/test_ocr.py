"""اختبارات القراءة الآلية للمستندات (AI-6) على مستندات تجريبية مصوّرة كصور موبايل (بيانات وهمية)."""
import os

import pytest

from app.ai import ocr
from app.models import RequiredDocument, Student, User, hash_nid
from app.security import hash_password
from tests.conftest import PW

pytestmark = pytest.mark.skipif(not ocr.available(), reason="Tesseract غير مثبّت")
FX = os.path.join(os.path.dirname(__file__), "fixtures")


def load(name):
    return open(os.path.join(FX, name), "rb").read()


def test_id_card_matches_owner_only():
    r = ocr.analyze(load("id_clean.jpg"), "image/jpeg", "national_id", hash_nid("30503131285319"))
    assert r["doc_type"] == "national_id" and r["national_id"] == {"status": "match"} and not r["issues"]
    other = ocr.analyze(load("id_clean.jpg"), "image/jpeg", "national_id", hash_nid("30409271289391"))
    assert other["national_id"]["status"] == "mismatch" and other["issues"]


def test_id_card_phone_photo():
    r = ocr.analyze(load("id_phone.jpg"), "image/jpeg", "national_id", hash_nid("30409271289391"))
    assert r["national_id"]["status"] == "match"


def test_receipt_fields_and_fee():
    r = ocr.analyze(load("receipt_phone.jpg"), "image/jpeg", "receipt", fee=350)
    assert r["doc_type"] == "receipt"
    assert r["receipt"] == {"reference": "1621911", "amount": 350.0, "amount_matches_fee": True}
    wrong = ocr.analyze(load("receipt_phone.jpg"), "image/jpeg", "receipt", fee=50)
    assert any("لا يساوي رسوم الخدمة" in i for i in wrong["issues"])


def test_wrong_document_type_flagged():
    r = ocr.analyze(load("cert_phone.jpg"), "image/jpeg", "national_id", hash_nid("30503131285319"))
    assert r["doc_type"] == "certificate" and any("نوع المستند" in i for i in r["issues"])


def test_digital_pdf_text_layer():
    from fpdf import FPDF
    pdf = FPDF()
    pdf.add_page()
    pdf.set_font("Helvetica", size=14)
    pdf.multi_cell(0, 10, "Payment receipt - Transaction reference 778899 - amount 50 EGP - paid successfully")
    r = ocr.analyze(bytes(pdf.output()), "application/pdf", "receipt", fee=50)
    assert r["confidence"] == 99.0 and r["receipt"]["reference"] == "778899" and r["receipt"]["amount_matches_fee"]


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
