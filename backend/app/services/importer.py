"""استيراد كشوف الطلاب والموظفين من Excel (upsert، بدون طباعة بيانات شخصية)."""
import re

from ..nid import parse
from ..models import Department, Role, Staff, Student, User, hash_nid

ROLE_AR = {"موظف": Role.staff, "مشرف": Role.supervisor, "أدمن": Role.admin, "ادمن": Role.admin,
           "staff": Role.staff, "supervisor": Role.supervisor, "admin": Role.admin}


def _valid_nid(v) -> str | None:
    s = str(v or "").strip()
    return s if re.fullmatch(r"\d{14}", s) else None


def import_students(db, ws, year: int) -> dict:
    """الأعمدة: م | الكود | الاسم | حالة القيد | رقم البطاقة"""
    new = upd = 0
    skipped: list[str] = []
    for r in ws.iter_rows(min_row=2, values_only=True):
        _, code, name, status, nid = (list(r) + [None] * 5)[:5]
        if not code or not name:
            continue
        code, nid = str(code).strip(), _valid_nid(nid)
        if not nid:
            skipped.append(code)
            continue
        born, gov = parse(nid)
        vals = dict(full_name=str(name).strip(), enrollment_status=str(status or "").strip(),
                    academic_year=year, nid_hash=hash_nid(nid), nid_last4=nid[-4:], birth_date=born,
                    governorate=gov)
        s = db.query(Student).filter_by(code=code).one_or_none()
        if s:
            for k, v in vals.items():
                setattr(s, k, v)
            upd += 1
        else:
            db.add(Student(code=code, **vals))
            new += 1
    db.flush()
    return {"new": new, "updated": upd, "skipped_codes": skipped}


def department_by_name(db, name: str | None) -> Department | None:
    if not name:
        return None
    name = str(name).strip()
    d = db.query(Department).filter_by(name=name).one_or_none()
    if not d:
        d = Department(name=name)
        db.add(d)
        db.flush()
    return d


def import_staff(db, ws) -> dict:
    """الأعمدة: الاسم | الرقم القومي | الكود الوظيفي | القسم | الدور (موظف/مشرف/أدمن)"""
    new = upd = 0
    skipped: list[int] = []
    for i, r in enumerate(ws.iter_rows(min_row=2, values_only=True), start=2):
        name, nid, job, dept, role = (list(r) + [None] * 5)[:5]
        nid = _valid_nid(nid)
        if not name or not nid:
            skipped.append(i)
            continue
        d = department_by_name(db, dept)
        vals = dict(full_name=str(name).strip(), job_code=str(job or "").strip() or None,
                    department_id=d.id if d else None,
                    role=ROLE_AR.get(str(role or "").strip().lower(), Role.staff))
        h = hash_nid(nid)
        s = db.query(Staff).filter_by(nid_hash=h).one_or_none()
        if s:
            for k, v in vals.items():
                setattr(s, k, v)
            u = db.query(User).filter_by(staff_id=s.id).first()
            if u:
                u.role = s.role  # مزامنة الدور مع الحساب المفعّل
            upd += 1
        else:
            db.add(Staff(nid_hash=h, nid_last4=nid[-4:], **vals))
            new += 1
    db.flush()
    return {"new": new, "updated": upd, "skipped_rows": skipped}
