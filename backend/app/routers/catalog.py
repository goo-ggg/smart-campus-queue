"""كتالوج عام للطلاب: الأقسام والخدمات والمستندات والرسوم والشروط والانتظار الحالي والازدحام."""
from datetime import date as Date, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from scq_ai.text import norm

from ..ai_bridge import forecast_department
from ..db import get_db
from ..deps import student_only
from ..models import Counter, Department, Service, User
from ..services import queue
from ..timeutil import local_now
from .common import get_or_404

router = APIRouter(prefix="/catalog", tags=["catalog"])
WEEKDAYS_AR = ["الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت", "الأحد"]


def _service(db, s: Service) -> dict:
    ahead = len(queue.queue_for(db, [s.id]))
    est = queue.estimate(db, s, ahead)
    counters = db.query(Counter).join(Counter.services).filter(Service.id == s.id).order_by(Counter.id).all()
    return {"id": s.id, "name": s.name, "description": s.description, "prefix": s.prefix, "category": s.category,
            "avg_minutes": s.avg_minutes, "fee": s.fee, "payment_note": s.payment_note,
            "conditions": [c.get("label") for c in (s.conditions or [])],
            "counters": [c.name for c in counters],
            "waiting": ahead, "estimated_minutes": est["minutes"], "estimated_range": est["range"],
            "open_counters": est["open_counters"],
            "required_documents": [{"id": d.id, "name": d.name, "is_mandatory": d.is_mandatory}
                                   for d in s.required_documents]}


def live_info(db, d: Department) -> dict:
    """«مؤشر الازدحام الحالي»."""
    waiting = len(queue.queue_for(db, [s.id for s in d.services]))
    total = len(d.counters)
    active = sum(1 for c in d.counters if c.is_open and not c.is_paused)
    avgs = [s.avg_minutes for s in d.services] or [5]
    avg = sum(avgs) / len(avgs)
    load = waiting * avg / (max(1, active) * 60)  # دقائق العمل المتراكمة ÷ ساعة عمل الشبابيك
    pct = min(100, round(load * 100))
    open_now = queue.department_open(db, d)
    if not open_now:
        label = "closed"
    elif waiting == 0:
        label = "instant"
    elif pct >= 70:
        label = "high"
    elif waiting * avg / max(1, active) <= 5:
        label = "fast"
    else:
        label = "available"
    return {"waiting": waiting, "active_counters": active, "total_counters": total,
            "avg_service_minutes": round(avg, 1), "congestion_percent": pct, "status": label,
            "is_open_now": open_now}


@router.get("/departments")
def departments(q: str | None = None, db: Session = Depends(get_db)):
    out, qn = [], norm(q) if q else None
    for d in db.query(Department).filter_by(is_active=True).order_by(Department.id):
        svcs = [_service(db, s) for s in d.services if s.is_active]
        if qn:
            svcs = [s for s in svcs if qn in norm(s["name"] + " " + s["description"] + " " + d.name)]
            if not svcs:
                continue
        out.append({"id": d.id, "name": d.name, "location": d.location, "directions": d.directions or [],
                    "categories": sorted({s["category"] for s in svcs if s["category"]}),
                    "hours": [{"weekday": h.weekday, "opens": h.opens.isoformat(timespec="minutes"),
                               "closes": h.closes.isoformat(timespec="minutes")} for h in d.hours],
                    **live_info(db, d), "services": svcs})
    return out


@router.get("/summary")
def summary(db: Session = Depends(get_db)):
    """«15 شباكًا متاح الآن — متوسط الإنجاز العام»."""
    depts = db.query(Department).filter_by(is_active=True).all()
    infos = [live_info(db, d) for d in depts]
    waits = [s["estimated_minutes"] for d in depts for s in (_service(db, x) for x in d.services if x.is_active)]
    return {"open_counters": sum(i["active_counters"] for i in infos),
            "waiting": sum(i["waiting"] for i in infos),
            "avg_wait_minutes": round(sum(waits) / len(waits), 1) if waits else 0}


@router.get("/departments/{dept_id}/live")
def department_live(dept_id: int, db: Session = Depends(get_db)):
    d = get_or_404(db, Department, dept_id, "القسم غير موجود")
    info = live_info(db, d)
    today = forecast_department(db, d.id, weeks=8, days_ahead=1)["days"][0]
    now_h = local_now().hour
    later = [h for h in today["hours"] if h["hour"] > now_h]
    info["best_hour_today"] = min(later, key=lambda h: h["expected_tickets"])["hour"] if later else None
    info["location"], info["directions"] = d.location, d.directions or []
    return info


@router.get("/services/{service_id}")
def service(service_id: int, db: Session = Depends(get_db)):
    s = get_or_404(db, Service, service_id, "الخدمة غير موجودة")
    return {**_service(db, s), "department": s.department.name, "location": s.department.location,
            "is_open_now": queue.department_open(db, s.department)}


@router.get("/services/{service_id}/counters")
def service_counters(service_id: int, db: Session = Depends(get_db)):
    """«الشبابيك المتاحة لهذه المعاملة» + التوجيه الذكي لأسرع شباك (recommended)."""
    return queue.counters_for_service(db, get_or_404(db, Service, service_id, "الخدمة غير موجودة"))


@router.get("/services/{service_id}/days")
def service_days(service_id: int, days: int = Query(7, ge=1, le=14), db: Session = Depends(get_db)):
    """«اختيار اليوم»: الأيام القادمة وعدد الفترات المتاحة في كل يوم."""
    s = get_or_404(db, Service, service_id, "الخدمة غير موجودة")
    start, out = local_now().date(), []
    for i in range(days):
        d = start + timedelta(days=i)
        free = sum(1 for x in queue.slots(db, s, d) if x["available"])
        out.append({"date": d.isoformat(), "weekday": WEEKDAYS_AR[d.weekday()], "available_slots": free})
    return out


@router.get("/services/{service_id}/slots")
def service_slots(service_id: int, date: Date | None = None, db: Session = Depends(get_db)):
    """«الفترات الزمنية المتاحة» (مع الفترة الموصى بها)."""
    s = get_or_404(db, Service, service_id, "الخدمة غير موجودة")
    return queue.slots(db, s, date or local_now().date())


@router.get("/services/{service_id}/eligibility")
def eligibility(service_id: int, db: Session = Depends(get_db), u: User = Depends(student_only)):
    """«شروط قبول الطلب» مع التحقق الرقمي التلقائي."""
    return queue.eligibility(u.student, get_or_404(db, Service, service_id, "الخدمة غير موجودة"))
