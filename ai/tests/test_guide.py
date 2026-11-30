"""أسماء مستندات «دليل مستندات خدمات الطالب»: نوع المستند المتوقع، وصياغة المساعد."""
from scq_ai import assistant
from scq_ai.ocr import expected_kind


def test_expected_kind_for_guide_documents():
    assert expected_kind("صورة بطاقة الرقم القومي - الوجهين") == "national_id"
    assert expected_kind("بطاقة ٦ جند") == "military"            # مش بطاقة رقم قومي
    assert expected_kind("البطاقة العلاجية") is None
    assert expected_kind("طلب إصدار بطاقة التأمين الصحي") is None
    assert expected_kind("صورة الكارنيه السابق") is None
    assert expected_kind("الفاتورة وإيصال السداد") == "receipt"
    assert expected_kind("بيان حالة بالمواد والدرجات") == "certificate"


def test_assistant_labels_requirement_and_system_documents():
    svc = {"id": 1, "name": "رسوم الكارنيه أو بدل فاقد", "description": "", "department": "الخزينة", "avg_minutes": 3,
           "documents": [{"name": "صورة بطاقة الرقم القومي - الوجهين", "requirement": "mandatory", "method": "upload"},
                         {"name": "إقرار الفقد", "requirement": "conditional", "method": "data"},
                         {"name": "الفاتورة وإيصال السداد", "requirement": "mandatory", "method": "system"}]}
    a = assistant.answer("رسوم الكارنيه بدل فاقد", [svc])
    assert "إقرار الفقد (عند الحاجة)" in a["answer"] and "الفاتورة وإيصال السداد (يصدره النظام)" in a["answer"]
