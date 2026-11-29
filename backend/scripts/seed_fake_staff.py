"""موظفون وهميون للتجربة: python -m scripts.seed_fake_staff [العدد]
الأرقام القومية وهمية (كود محافظة 99 غير موجود). يطبع بيانات الدخول التجريبية."""
import random
import sys

from app.db import SessionLocal
from app.models import Role, Staff, hash_nid
from app.services.importer import department_by_name

FIRST = ["محمد", "أحمد", "محمود", "منى", "هبة", "سارة", "ياسر", "هالة", "إبراهيم", "نهى", "خالد", "دعاء"]
MID = ["علي", "حسن", "السيد", "عبدالله", "مصطفى", "إبراهيم", "فتحي", "سعيد"]
LAST = ["الشرقاوي", "المنسي", "عبدالعال", "النجار", "الدسوقي", "البحيري", "عطية", "الجمل"]
DEPTS = ["شؤون الطلاب", "الخزينة", "رعاية الشباب", "الدراسات العليا"]


def fake_nid(rng) -> str:
    return f"2{rng.randint(78, 99):02d}{rng.randint(1, 12):02d}{rng.randint(1, 28):02d}99{rng.randint(0, 9999):04d}{rng.randint(0, 9)}"


def main(n: int = 12):
    rng = random.Random(42)
    with SessionLocal() as db:
        for i in range(n):
            nid = fake_nid(rng)
            if db.query(Staff).filter_by(nid_hash=hash_nid(nid)).first():
                continue
            role = Role.admin if i == 0 else Role.supervisor if i == 1 else Role.staff
            dept = department_by_name(db, DEPTS[i % len(DEPTS)])
            db.add(Staff(full_name=f"{rng.choice(FIRST)} {rng.choice(MID)} {rng.choice(LAST)}",
                         nid_hash=hash_nid(nid), nid_last4=nid[-4:], job_code=f"E{1000 + i}",
                         department_id=dept.id, role=role))
            print(f"{role.value:<10} {dept.name:<16} {nid}")
        db.commit()


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 12)
