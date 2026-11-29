"""كتالوج خدمات شؤون الطلاب (مثال واقعي من التصميم، قابل للتعديل): python -m scripts.seed_catalog"""
from datetime import time

from app.db import SessionLocal
from app.models import Counter, RequiredDocument, Service, WorkingHour
from app.services.importer import department_by_name

ID = "صورة البطاقة الشخصية"
FEES = "إيصال سداد الرسوم"
ENROLLED = {"type": "enrolled", "label": "سريان القيد الأكاديمي للعام الحالي"}
ORIGINALS = {"type": "manual", "label": "إحضار أصول المستندات عند الشباك"}
# (الاسم، الحرف، المدة، الوصف، التصنيف، الرسوم، المستندات، الشروط)
CATALOG = {
    "شؤون الطلاب": ("مجمع شبابيك الخدمات المركزية — الدور الأرضي", [
        ("استخراج بيان نجاح / شهادة تخرج", "A", 5, "بيان درجات أو شهادة تخرج معتمدة", "الشهادات وبيانات النجاح", 50,
         [ID, FEES], [ENROLLED]),
        ("شهادة قيد موجهة لجهة رسمية", "B", 4, "إثبات قيد للجهات الخارجية والتجنيد", "إثبات القيد والتجنيد", 30,
         [ID, FEES], [ENROLLED]),
        ("إجراءات تأجيل التجنيد", "C", 5, "نماذج 2 و6 جند للطلاب الذكور", "إثبات القيد والتجنيد", 0,
         [ID, "نموذج 2 جند"], [ENROLLED, ORIGINALS]),
        ("استخراج أو تجديد الكارنيه", "D", 4, "كارنيه جديد أو بدل فاقد", "الكارنيهات والبطاقات", 20,
         [ID, "صورة شخصية حديثة"], [ENROLLED]),
        ("طلب إخلاء طرف وتصفية حسابات", "E", 5, "للخريجين والمحوّلين", "التحويلات والتشعيب", 0,
         [ID], [{"type": "years", "years": [4], "label": "طلاب الفرقة الرابعة/الخريجون"}]),
        ("استفسار عام", "Q", 3, "لم تجد المعاملة المطلوبة؟", "", 0, [], []),
    ]),
    "الخزينة": ("المبنى الرئيسي — الدور الأرضي", [
        ("سداد المصروفات الدراسية", "F", 4, "دفع المصروفات", "", 0, [ID], []),
        ("استرداد رسوم", "G", 10, "استرداد رسوم مدفوعة", "", 0, [ID, "إيصال الدفع الأصلي"], [ENROLLED]),
    ]),
    "رعاية الشباب": ("بجوار مكتب رعاية الشباب", [
        ("طلب دعم المصروفات وإعانة التكافل الاجتماعي", "H", 10, "دعم الطلاب غير القادرين", "", 0,
         ["بطاقة الرقم القومي", "إثبات القيد أو الكارنيه", "بيان الدخل أو المفردات"],
         [ENROLLED, {"type": "manual", "label": "خلو السجل من عقوبات تأديبية"}, ORIGINALS]),
        ("الاشتراك في الأنشطة", "J", 5, "أنشطة رياضية وفنية وثقافية", "", 0, [ID], []),
    ]),
}


def main():
    with SessionLocal() as db:
        for dname, (location, services) in CATALOG.items():
            d = department_by_name(db, dname)
            d.location = d.location or location
            if not d.hours:  # الأحد-الخميس 9:00-14:00 (weekday: 0=الاثنين)
                d.hours = [WorkingHour(weekday=w, opens=time(9), closes=time(14)) for w in (6, 0, 1, 2, 3)]
            created = []
            for name, prefix, avg, desc, cat, fee, docs, conds in services:
                s = db.query(Service).filter_by(department_id=d.id, name=name).first()
                if not s:
                    s = Service(department_id=d.id, name=name, prefix=prefix, avg_minutes=avg, description=desc,
                                category=cat, fee=fee, payment_note="إلكتروني (ميزة/فيزا) أو نقدي" if fee else "",
                                conditions=conds, required_documents=[RequiredDocument(name=x) for x in docs])
                    db.add(s)
                created.append(s)
            db.flush()
            if not d.counters:
                for i in (1, 2):
                    db.add(Counter(department_id=d.id, name=f"شباك {i}", services=created))
        db.commit()
    print("تم إنشاء الأقسام والخدمات والشبابيك")


if __name__ == "__main__":
    main()
