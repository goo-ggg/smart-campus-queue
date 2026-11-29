"""اختبارات القراءة الآلية للمستندات (AI-6) على مستندات تجريبية مصوّرة كصور موبايل (بيانات وهمية)."""
import os

import pytest

from scq_ai import ocr

pytestmark = pytest.mark.skipif(not ocr.available(), reason="Tesseract غير مثبّت")
FX = os.path.join(os.path.dirname(__file__), "fixtures")


def load(name):
    return open(os.path.join(FX, name), "rb").read()


def owner(nid):
    """في النظام الحقيقي يقارن الباك إند ببصمة الطالب؛ هنا مقارنة مباشرة بالرقم الوهمي."""
    return lambda read: read == nid


def test_id_card_matches_owner_only():
    r = ocr.analyze(load("id_clean.jpg"), "image/jpeg", "national_id", owner("30503131285319"))
    assert r["doc_type"] == "national_id" and r["national_id"] == {"status": "match"} and not r["issues"]
    other = ocr.analyze(load("id_clean.jpg"), "image/jpeg", "national_id", owner("30409271289391"))
    assert other["national_id"]["status"] == "mismatch" and other["issues"]


def test_id_card_phone_photo():
    r = ocr.analyze(load("id_phone.jpg"), "image/jpeg", "national_id", owner("30409271289391"))
    assert r["national_id"]["status"] == "match"


def test_receipt_fields_and_fee():
    r = ocr.analyze(load("receipt_phone.jpg"), "image/jpeg", "receipt", fee=350)
    assert r["doc_type"] == "receipt"
    assert r["receipt"] == {"reference": "1621911", "amount": 350.0, "amount_matches_fee": True}
    wrong = ocr.analyze(load("receipt_phone.jpg"), "image/jpeg", "receipt", fee=50)
    assert any("لا يساوي رسوم الخدمة" in i for i in wrong["issues"])


def test_wrong_document_type_flagged():
    r = ocr.analyze(load("cert_phone.jpg"), "image/jpeg", "national_id", owner("30503131285319"))
    assert r["doc_type"] == "certificate" and any("نوع المستند" in i for i in r["issues"])


def test_digital_pdf_text_layer():
    from fpdf import FPDF
    pdf = FPDF()
    pdf.add_page()
    pdf.set_font("Helvetica", size=14)
    pdf.multi_cell(0, 10, "Payment receipt - Transaction reference 778899 - amount 50 EGP - paid successfully")
    r = ocr.analyze(bytes(pdf.output()), "application/pdf", "receipt", fee=50)
    assert r["confidence"] == 99.0 and r["receipt"]["reference"] == "778899" and r["receipt"]["amount_matches_fee"]
