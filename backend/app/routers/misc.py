"""الإشعارات (7) + التقارير (8) + الـ AI."""
import io
from datetime import date, timedelta

import openpyxl
from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session

from ..ai_bridge import assistant_answer, forecast_department, train_wait_model
from ..db import get_db
from ..deps import admin_only, current_user, manager_only
from ..models import Department, Notification, Service, User
from ..schemas import AssistantIn, NotificationOut
from ..services import queue, stats
from ..timeutil import local_now, minutes, to_local
from .common import get_or_404

router = APIRouter()


# ------------------------------------------------------------ الإشعارات
@router.get("/notifications", response_model=list[NotificationOut], tags=["notifications"])
def notifications(unread: bool = False, limit: int = Query(30, le=100), db: Session = Depends(get_db),
                  u: User = Depends(current_user)):
    q = db.query(Notification).filter_by(user_id=u.id)
    if unread:
        q = q.filter_by(is_read=False)
    return q.order_by(Notification.id.desc()).limit(limit).all()


@router.post("/notifications/{nid}/read", status_code=204, tags=["notifications"])
def read_one(nid: int, db: Session = Depends(get_db), u: User = Depends(current_user)):
    db.query(Notification).filter_by(id=nid, user_id=u.id).update({"is_read": True})
    db.commit()


@router.post("/notifications/read-all", status_code=204, tags=["notifications"])
def read_all(db: Session = Depends(get_db), u: User = Depends(current_user)):
    db.query(Notification).filter_by(user_id=u.id, is_read=False).update({"is_read": True})
    db.commit()


# ------------------------------------------------------------ التقارير
def _range(date_from: date | None, date_to: date | None):
    to = date_to or local_now().date()
    return date_from or to - timedelta(days=29), to


@router.get("/stats/overview", tags=["stats"])
def overview(date_from: date | None = None, date_to: date | None = None, department_id: int | None = None,
             db: Session = Depends(get_db), _=Depends(manager_only)):
    return stats.overview(db, *_range(date_from, date_to), department_id)


@router.get("/stats/staff", tags=["stats"])
def staff_perf(date_from: date | None = None, date_to: date | None = None, department_id: int | None = None,
               db: Session = Depends(get_db), _=Depends(manager_only)):
    return stats.staff_performance(db, *_range(date_from, date_to), department_id)


@router.get("/stats/export.xlsx", tags=["stats"])
def export(date_from: date | None = None, date_to: date | None = None, department_id: int | None = None,
           db: Session = Depends(get_db), _=Depends(manager_only)):
    f, t = _range(date_from, date_to)
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title, ws.sheet_view.rightToLeft = "التذاكر", True
    ws.append(["الرقم", "اليوم", "الخدمة", "الحالة", "المصدر", "وقت الحجز", "الانتظار (د)", "مدة الخدمة (د)",
               "الشباك"])
    for tk in stats.tickets_in(db, f, t, department_id):
        w, s = minutes(tk.created_at, tk.called_at), minutes(tk.serving_at, tk.finished_at)
        ws.append([tk.number, tk.day.isoformat(), tk.service.name, tk.status.value, tk.source,
                   to_local(tk.created_at).strftime("%H:%M"), round(w, 1) if w is not None else None,
                   round(s, 1) if s is not None else None, tk.counter.name if tk.counter else None])
    ws2 = wb.create_sheet("أداء الموظفين")
    ws2.sheet_view.rightToLeft = True
    ws2.append(["الموظف", "عدد الخدمات", "متوسط مدة الخدمة", "متوسط التقييم"])
    for r in stats.staff_performance(db, f, t, department_id):
        ws2.append([r["name"], r["served"], r["avg_service_minutes"], r["avg_rating"]])
    buf = io.BytesIO()
    wb.save(buf)
    return Response(buf.getvalue(),
                    media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f'attachment; filename="scq-report-{f}-{t}.xlsx"'})


# ------------------------------------------------------------ AI
@router.get("/ai/wait-estimate", tags=["ai"])
def wait_estimate(service_id: int, db: Session = Depends(get_db)):
    s = get_or_404(db, Service, service_id, "الخدمة غير موجودة")
    return queue.estimate(db, s, len(queue.queue_for(db, [s.id])))


@router.get("/ai/forecast", tags=["ai"])
def forecast(department_id: int, weeks: int = Query(8, ge=1, le=52), db: Session = Depends(get_db),
             _=Depends(manager_only)):
    get_or_404(db, Department, department_id, "القسم غير موجود")
    return forecast_department(db, department_id, weeks)


@router.post("/ai/assistant", tags=["ai"])
def ask(body: AssistantIn, db: Session = Depends(get_db)):
    def wait_info(service_id: int):
        s = db.get(Service, service_id)
        return queue.estimate(db, s, len(queue.queue_for(db, [s.id])))
    return assistant_answer(db, body.question, wait_info)


@router.post("/ai/wait-model/train", tags=["ai"])
def train(db: Session = Depends(get_db), _=Depends(admin_only)):
    return train_wait_model(db)


@router.get("/ai/ratings-insights", tags=["ai"])
def insights(date_from: date | None = None, date_to: date | None = None, department_id: int | None = None,
             db: Session = Depends(get_db), _=Depends(manager_only)):
    return stats.ratings_insights(db, *_range(date_from, date_to), department_id)
