"""الملف الشخصي + صندوق الشكاوى والمقترحات + الدعم الفني + لوحة اليوم."""
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session

from ..ai_bridge import analyze_sentiment as analyze
from ..audit import audit
from ..config import settings
from ..db import get_db
from ..deps import admin_only, current_user, manager_only, staff_only
from ..models import MANAGER_ROLES, Counter, Department, Feedback, Role, SupportTicket, User
from ..schemas import FeedbackIn, ProfileUpdate, SupportIn
from ..services import queue, stats
from .common import get_or_404

router = APIRouter()
DEFAULT_PREFS = {
    Role.student: {"near_turn": True, "email": True},
    "staff": {"sound_on_call": True, "transfer_alert": True, "peak_alert": True, "daily_report_email": False,
              "email": True},
}


def _prefs(u: User) -> dict:
    base = DEFAULT_PREFS[Role.student] if u.role == Role.student else DEFAULT_PREFS["staff"]
    return {**base, **(u.prefs or {})}


# ------------------------------------------------------------ الملف الشخصي
@router.get("/profile", tags=["profile"])
def profile(db: Session = Depends(get_db), u: User = Depends(current_user)):
    base = {"id": u.id, "role": u.role.value, "full_name": u.full_name, "email": u.email, "phone": u.phone,
            "prefs": _prefs(u)}
    if u.student:
        s = u.student
        return {**base, "national_id_masked": "••••••••••" + s.nid_last4, "birth_date": s.birth_date,
                "governorate": s.governorate, "college": settings.college_name, "division": s.division,
                "academic_year": s.academic_year, "code": s.code, "advisor": s.advisor,
                "enrollment_status": s.enrollment_status}
    sf = u.staff_profile
    c = db.query(Counter).filter_by(operator_id=u.id, is_open=True).first()
    return {**base, "job_code": sf.job_code if sf else None, "job_title": sf.job_title if sf else None,
            "department": sf.department.name if sf and sf.department else None, "college": settings.college_name,
            "current_counter": {"id": c.id, "name": c.name} if c else None}


@router.patch("/profile", tags=["profile"])
def update_profile(body: ProfileUpdate, db: Session = Depends(get_db), u: User = Depends(current_user)):
    data = body.model_dump(exclude_unset=True)
    if "email" in data:
        other = db.query(User).filter_by(email=data["email"]).first() if data["email"] else None
        if other and other.id != u.id:
            raise HTTPException(409, "البريد مستخدم")
        u.email = data["email"]
    if "phone" in data:
        u.phone = data["phone"]
    if "division" in data:
        if not u.student:
            raise HTTPException(422, "القسم الأكاديمي للطلاب فقط")
        u.student.division = data["division"]
    if data.get("prefs"):
        u.prefs = {**(u.prefs or {}), **data["prefs"]}
    db.commit()
    return profile(db, u)


# ------------------------------------------------------------ الشكاوى والمقترحات
@router.post("/feedback", status_code=201, tags=["feedback"])
def send_feedback(body: FeedbackIn, db: Session = Depends(get_db), u: User = Depends(current_user)):
    if body.department_id:
        get_or_404(db, Department, body.department_id, "القسم غير موجود")
    a = analyze(body.details)
    f = Feedback(user_id=u.id, kind=body.kind, department_id=body.department_id, details=body.details.strip(),
                 sentiment=a["label"], topics=a["topics"])
    db.add(f)
    db.commit()
    return {"id": f.id, "detail": "شكرًا، سيتم فحص رسالتك من إدارة الجودة"}


@router.get("/feedback", tags=["feedback"])
def list_feedback(kind: str | None = None, status: str | None = None, department_id: int | None = None,
                  limit: int = Query(50, le=200), db: Session = Depends(get_db), _=Depends(manager_only)):
    q = db.query(Feedback)
    for col, val in (("kind", kind), ("status", status), ("department_id", department_id)):
        if val:
            q = q.filter(getattr(Feedback, col) == val)
    return [{"id": f.id, "kind": f.kind, "department_id": f.department_id, "details": f.details,
             "sentiment": f.sentiment, "topics": f.topics, "status": f.status, "created_at": f.created_at}
            for f in q.order_by(Feedback.id.desc()).limit(limit)]


@router.patch("/feedback/{fid}", tags=["feedback"])
def update_feedback(fid: int, status: str = Query(pattern="^(new|reviewed|closed)$"), db: Session = Depends(get_db),
                    u: User = Depends(manager_only)):
    f = get_or_404(db, Feedback, fid)
    f.status = status
    audit(db, u, f"feedback_{status}", "feedback", f.id)
    db.commit()
    return {"id": f.id, "status": f.status}


# ------------------------------------------------------------ الدعم الفني
@router.post("/support/tickets", status_code=201, tags=["support"])
def open_support(body: SupportIn, db: Session = Depends(get_db), u: User = Depends(staff_only)):
    cid = body.counter_id
    if cid is None:  # «يتم التعرف على الشباك تلقائيًا»
        c = db.query(Counter).filter_by(operator_id=u.id, is_open=True).first()
        cid = c.id if c else None
    elif not db.get(Counter, cid):
        raise HTTPException(404, "الشباك غير موجود")
    t = SupportTicket(user_id=u.id, counter_id=cid, category=body.category, priority=body.priority,
                      description=body.description.strip())
    db.add(t)
    db.commit()
    return {"id": t.id, "counter_id": cid, "status": t.status}


@router.get("/support/tickets", tags=["support"])
def list_support(db: Session = Depends(get_db), u: User = Depends(staff_only)):
    q = db.query(SupportTicket)
    if u.role != Role.admin:
        q = q.filter_by(user_id=u.id)
    return [{"id": t.id, "counter_id": t.counter_id, "category": t.category, "priority": t.priority,
             "description": t.description, "status": t.status, "created_at": t.created_at}
            for t in q.order_by(SupportTicket.id.desc())]


@router.patch("/support/tickets/{tid}", tags=["support"])
def update_support(tid: int, status: str = Query(pattern="^(open|in_progress|resolved)$"),
                   db: Session = Depends(get_db), u: User = Depends(admin_only)):
    t = get_or_404(db, SupportTicket, tid)
    t.status = status
    db.commit()
    return {"id": t.id, "status": t.status}


# ------------------------------------------------------------ لوحة اليوم
def _scope(db, u: User, counter_id: int | None, department_id: int | None):
    if counter_id:
        c = get_or_404(db, Counter, counter_id, "الشباك غير موجود")
        if not queue.can_use_department(u, c.department_id):
            raise HTTPException(403, "هذا الشباك يتبع قسمًا آخر")
        return c, None, c.name
    if u.role not in MANAGER_ROLES:
        c = db.query(Counter).filter_by(operator_id=u.id, is_open=True).first()
        if c:
            return c, None, c.name
        return None, u.department_id, "القسم"
    return None, department_id, "القسم" if department_id else "كل الأقسام"


@router.get("/stats/today", tags=["stats"])
def today(counter_id: int | None = None, department_id: int | None = None, db: Session = Depends(get_db),
          u: User = Depends(staff_only)):
    """«إحصائية سريعة للأداء اليومي» و«أداء الشباك ومؤشرات الكفاءة» ولوحة الموظف الرئيسية."""
    c, dept, _ = _scope(db, u, counter_id, department_id)
    return stats.today_dashboard(db, c, dept)


@router.get("/stats/today/export.pdf", tags=["stats"])
def today_pdf(counter_id: int | None = None, department_id: int | None = None, db: Session = Depends(get_db),
              u: User = Depends(staff_only)):
    """«تصدير ملخص اليوم (PDF)» — عربي، مجاني (fpdf2)."""
    c, dept, name = _scope(db, u, counter_id, department_id)
    d = stats.today_dashboard(db, c, dept)
    try:
        data = stats.today_pdf(d, f"ملخص الأداء اليومي — {name}")
    except (FileNotFoundError, RuntimeError):
        raise HTTPException(503, "خط PDF العربي غير مثبّت على السيرفر (fonts-dejavu-core)")
    return Response(data, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="scq-day-{d["date"]}.pdf"'})
