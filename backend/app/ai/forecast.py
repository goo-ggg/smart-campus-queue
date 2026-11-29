"""AI-2: توقع الزحام لكل ساعة في الأيام القادمة + عدد الشبابيك المقترح.
طريقة إحصائية قابلة للتفسير: متوسط الوصول لكل (يوم، ساعة) في آخر N أسابيع."""
from collections import Counter as Count
from datetime import timedelta
from math import ceil

from ..models import Holiday, Service, Ticket, TicketStatus
from ..timeutil import local_now, to_local

UTILIZATION = 0.85  # لا نشغّل الموظف 100%
WEEKDAYS_AR = ["الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت", "الأحد"]


def forecast(db, dept_id: int, weeks: int = 8, days_ahead: int = 7) -> dict:
    today = local_now().date()
    since = today - timedelta(weeks=weeks)
    ts = (db.query(Ticket).join(Service, Ticket.service_id == Service.id)
          .filter(Service.department_id == dept_id, Ticket.day >= since, Ticket.day < today,
                  Ticket.status != TicketStatus.cancelled).all())
    arrivals = Count()
    for t in ts:
        lt = to_local(t.created_at)
        arrivals[(lt.weekday(), lt.hour)] += 1
    durations = [(t.finished_at - t.serving_at).total_seconds() / 60
                 for t in ts if t.finished_at and t.serving_at]
    if durations:
        svc = sum(durations) / len(durations)
    else:
        avgs = [s.avg_minutes for s in db.query(Service).filter_by(department_id=dept_id)]
        svc = sum(avgs) / len(avgs) if avgs else 5
    holidays = {h.day for h in db.query(Holiday).filter(Holiday.day >= today)}
    days = []
    for i in range(days_ahead):
        d = today + timedelta(days=i)
        hours = []
        for h in range(24):
            exp = arrivals[(d.weekday(), h)] / weeks
            if exp >= 0.5:
                hours.append({"hour": h, "expected_tickets": round(exp, 1),
                              "recommended_counters": max(1, ceil(exp * svc / 60 / UTILIZATION))})
        peak = max(hours, key=lambda x: x["expected_tickets"], default=None)
        days.append({"date": d.isoformat(), "weekday": WEEKDAYS_AR[d.weekday()], "closed": d in holidays,
                     "hours": [] if d in holidays else hours,
                     "peak_hour": None if d in holidays or not peak else peak["hour"],
                     "expected_total": 0 if d in holidays else round(sum(x["expected_tickets"] for x in hours), 1)})
    return {"department_id": dept_id, "history_tickets": len(ts), "avg_service_minutes": round(svc, 1),
            "days": days}
