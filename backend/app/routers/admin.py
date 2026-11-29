"""المرحلة 3: إدارة الكتالوج والمستخدمين (مشرف/أدمن)."""
import openpyxl
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile
from sqlalchemy.orm import Session

from ..audit import audit
from ..db import get_db
from ..deps import admin_only, client_ip, manager_only
from ..models import (AuditLog, Counter, Department, Holiday, RequiredDocument, Role, Service, Staff, User,
                      WorkingHour, hash_nid)
from ..schemas import (CounterIn, CounterOut, DepartmentIn, DepartmentOut, HolidayIn, HolidayOut, HourIn,
                       ServiceIn, ServiceOut, StaffIn, StaffOut)
from ..services import importer
from .common import counter_out, get_or_404

router = APIRouter(prefix="/admin", tags=["admin"])
MAX_XLSX = 5 * 1024 * 1024


def _xlsx(file: UploadFile):
    data = file.file.read(MAX_XLSX + 1)
    if len(data) > MAX_XLSX:
        raise HTTPException(413, "الملف أكبر من 5MB")
    try:
        import io
        return openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True).active
    except Exception:
        raise HTTPException(400, "ملف Excel غير صالح")


# ------------------------------------------------------------ الأقسام
@router.get("/departments", response_model=list[DepartmentOut])
def list_departments(db: Session = Depends(get_db), _=Depends(manager_only)):
    return db.query(Department).order_by(Department.id).all()


@router.post("/departments", response_model=DepartmentOut, status_code=201)
def create_department(body: DepartmentIn, request: Request, db: Session = Depends(get_db),
                      u: User = Depends(admin_only)):
    if db.query(Department).filter_by(name=body.name).first():
        raise HTTPException(409, "القسم موجود")
    d = Department(**body.model_dump())
    db.add(d)
    db.flush()
    audit(db, u, "create", "department", d.id, d.name, client_ip(request))
    db.commit()
    return d


@router.patch("/departments/{dept_id}", response_model=DepartmentOut)
def update_department(dept_id: int, body: DepartmentIn, request: Request, db: Session = Depends(get_db),
                      u: User = Depends(admin_only)):
    d = get_or_404(db, Department, dept_id)
    for k, v in body.model_dump().items():
        setattr(d, k, v)
    audit(db, u, "update", "department", d.id, d.name, client_ip(request))
    db.commit()
    return d


@router.put("/departments/{dept_id}/hours", status_code=204)
def set_hours(dept_id: int, body: list[HourIn], db: Session = Depends(get_db), u: User = Depends(manager_only)):
    d = get_or_404(db, Department, dept_id)
    for h in body:
        if h.opens >= h.closes:
            raise HTTPException(422, "وقت الفتح يجب أن يسبق وقت الإغلاق")
    d.hours = [WorkingHour(**h.model_dump()) for h in body]
    audit(db, u, "set_hours", "department", d.id)
    db.commit()


@router.get("/departments/{dept_id}/hours", response_model=list[HourIn])
def get_hours(dept_id: int, db: Session = Depends(get_db), _=Depends(manager_only)):
    return [HourIn(weekday=h.weekday, opens=h.opens, closes=h.closes) for h in get_or_404(db, Department, dept_id).hours]


# ------------------------------------------------------------ الخدمات
@router.get("/services", response_model=list[ServiceOut])
def list_services(db: Session = Depends(get_db), _=Depends(manager_only)):
    return db.query(Service).order_by(Service.id).all()


def _apply_service(s: Service, body: ServiceIn):
    for k, v in body.model_dump(exclude={"required_documents"}).items():
        setattr(s, k, v)
    s.required_documents = [RequiredDocument(**d.model_dump()) for d in body.required_documents]


@router.post("/services", response_model=ServiceOut, status_code=201)
def create_service(body: ServiceIn, request: Request, db: Session = Depends(get_db), u: User = Depends(manager_only)):
    get_or_404(db, Department, body.department_id, "القسم غير موجود")
    s = Service()
    _apply_service(s, body)
    db.add(s)
    db.flush()
    audit(db, u, "create", "service", s.id, s.name, client_ip(request))
    db.commit()
    return s


@router.put("/services/{service_id}", response_model=ServiceOut)
def update_service(service_id: int, body: ServiceIn, request: Request, db: Session = Depends(get_db),
                   u: User = Depends(manager_only)):
    s = get_or_404(db, Service, service_id)
    get_or_404(db, Department, body.department_id, "القسم غير موجود")
    _apply_service(s, body)
    audit(db, u, "update", "service", s.id, s.name, client_ip(request))
    db.commit()
    return s


# ------------------------------------------------------------ الشبابيك
@router.get("/counters", response_model=list[CounterOut])
def list_counters(db: Session = Depends(get_db), _=Depends(manager_only)):
    return [counter_out(db, c) for c in db.query(Counter).order_by(Counter.id)]


def _apply_counter(db, c: Counter, body: CounterIn):
    get_or_404(db, Department, body.department_id, "القسم غير موجود")
    svcs = db.query(Service).filter(Service.id.in_(body.service_ids)).all() if body.service_ids else []
    if len(svcs) != len(set(body.service_ids)):
        raise HTTPException(422, "خدمة غير موجودة")
    if any(s.department_id != body.department_id for s in svcs):
        raise HTTPException(422, "كل خدمات الشباك يجب أن تتبع نفس القسم")
    c.department_id, c.name, c.services = body.department_id, body.name, svcs


@router.post("/counters", response_model=CounterOut, status_code=201)
def create_counter(body: CounterIn, db: Session = Depends(get_db), u: User = Depends(manager_only)):
    c = Counter()
    _apply_counter(db, c, body)
    db.add(c)
    db.flush()
    audit(db, u, "create", "counter", c.id, c.name)
    db.commit()
    return counter_out(db, c)


@router.put("/counters/{counter_id}", response_model=CounterOut)
def update_counter(counter_id: int, body: CounterIn, db: Session = Depends(get_db), u: User = Depends(manager_only)):
    c = get_or_404(db, Counter, counter_id)
    _apply_counter(db, c, body)
    audit(db, u, "update", "counter", c.id, c.name)
    db.commit()
    return counter_out(db, c)


# ------------------------------------------------------------ الإجازات
@router.get("/holidays", response_model=list[HolidayOut])
def list_holidays(db: Session = Depends(get_db), _=Depends(manager_only)):
    return db.query(Holiday).order_by(Holiday.day).all()


@router.post("/holidays", response_model=HolidayOut, status_code=201)
def add_holiday(body: HolidayIn, db: Session = Depends(get_db), u: User = Depends(manager_only)):
    if db.query(Holiday).filter_by(day=body.day).first():
        raise HTTPException(409, "اليوم مسجّل كإجازة بالفعل")
    h = Holiday(**body.model_dump())
    db.add(h)
    audit(db, u, "create", "holiday", body.day.isoformat(), body.reason)
    db.commit()
    return h


@router.delete("/holidays/{holiday_id}", status_code=204)
def delete_holiday(holiday_id: int, db: Session = Depends(get_db), u: User = Depends(manager_only)):
    h = get_or_404(db, Holiday, holiday_id)
    audit(db, u, "delete", "holiday", h.day.isoformat())
    db.delete(h)
    db.commit()


# ------------------------------------------------------------ الموظفين والطلاب
def _staff_out(s: Staff) -> StaffOut:
    return StaffOut(id=s.id, full_name=s.full_name, nid_last4=s.nid_last4, job_code=s.job_code,
                    department_id=s.department_id, role=s.role.value, is_activated=s.is_activated,
                    is_approved=s.is_approved, job_title=s.job_title)


@router.get("/staff", response_model=list[StaffOut])
def list_staff(pending: bool = False, db: Session = Depends(get_db), _=Depends(manager_only)):
    q = db.query(Staff)
    if pending:
        q = q.filter_by(is_approved=False)
    return [_staff_out(s) for s in q.order_by(Staff.id)]


@router.post("/staff/{staff_id}/approve", response_model=StaffOut)
def approve_staff(staff_id: int, approve: bool = True, db: Session = Depends(get_db), u: User = Depends(admin_only)):
    """اعتماد (أو رفض) طلب تسجيل موظف من الشاشة."""
    s = get_or_404(db, Staff, staff_id, "الموظف غير موجود")
    acc = db.query(User).filter_by(staff_id=s.id).first()
    if approve:
        s.is_approved = s.is_activated = True
        if acc:
            acc.is_active = True
        audit(db, u, "approve", "staff", s.id)
    else:
        if acc:
            db.delete(acc)
        audit(db, u, "reject", "staff", s.id)
        db.flush()
        db.delete(s)
        db.commit()
        return _staff_out(s)
    db.commit()
    return _staff_out(s)


@router.post("/staff", response_model=StaffOut, status_code=201)
def add_staff(body: StaffIn, db: Session = Depends(get_db), u: User = Depends(admin_only)):
    try:
        role = Role(body.role)
    except ValueError:
        raise HTTPException(422, "دور غير صالح")
    if role == Role.student:
        raise HTTPException(422, "دور غير صالح")
    h = hash_nid(body.national_id)
    if db.query(Staff).filter_by(nid_hash=h).first():
        raise HTTPException(409, "الموظف موجود")
    if body.department_id:
        get_or_404(db, Department, body.department_id, "القسم غير موجود")
    s = Staff(full_name=body.full_name, nid_hash=h, nid_last4=body.national_id[-4:], job_code=body.job_code,
              department_id=body.department_id, role=role, job_title=body.job_title, is_approved=True)
    db.add(s)
    db.flush()
    audit(db, u, "create", "staff", s.id)
    db.commit()
    return _staff_out(s)


@router.post("/staff/import")
def import_staff(file: UploadFile = File(...), db: Session = Depends(get_db), u: User = Depends(admin_only)):
    res = importer.import_staff(db, _xlsx(file))
    audit(db, u, "import", "staff", detail=f"new={res['new']} updated={res['updated']}")
    db.commit()
    return res


@router.post("/students/import")
def import_students(year: int = Query(ge=1, le=6), file: UploadFile = File(...), db: Session = Depends(get_db),
                    u: User = Depends(admin_only)):
    res = importer.import_students(db, _xlsx(file), year)
    audit(db, u, "import", "students", detail=f"year={year} new={res['new']} updated={res['updated']}")
    db.commit()
    return res


@router.patch("/users/{user_id}/active")
def set_user_active(user_id: int, active: bool, db: Session = Depends(get_db), u: User = Depends(admin_only)):
    target = get_or_404(db, User, user_id)
    if target.id == u.id:
        raise HTTPException(400, "لا يمكنك تعطيل حسابك")
    target.is_active = active
    target.token_version += 1  # يطرده من كل الجلسات
    audit(db, u, "activate" if active else "deactivate", "user", target.id)
    db.commit()
    return {"id": target.id, "is_active": target.is_active}


@router.get("/audit")
def audit_logs(limit: int = Query(100, le=500), offset: int = 0, db: Session = Depends(get_db),
               _=Depends(admin_only)):
    rows = db.query(AuditLog).order_by(AuditLog.id.desc()).offset(offset).limit(limit).all()
    return [{"id": r.id, "actor_id": r.actor_id, "action": r.action, "entity": r.entity,
             "entity_id": r.entity_id, "detail": r.detail, "ip": r.ip, "at": r.at} for r in rows]
