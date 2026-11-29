"""المرحلة 8: مؤشرات الأداء والتقارير."""
from collections import Counter as Count, defaultdict
from datetime import date

from ..models import Rating, Service, Ticket, TicketStatus, User
from ..timeutil import minutes, to_local

S = TicketStatus


def _avg(xs):
    xs = [x for x in xs if x is not None]
    return round(sum(xs) / len(xs), 1) if xs else None


def tickets_in(db, date_from: date, date_to: date, dept_id: int | None = None):
    q = db.query(Ticket).join(Service, Ticket.service_id == Service.id).filter(
        Ticket.day >= date_from, Ticket.day <= date_to)
    if dept_id:
        q = q.filter(Service.department_id == dept_id)
    return q.all()


def overview(db, date_from: date, date_to: date, dept_id: int | None = None) -> dict:
    ts = tickets_in(db, date_from, date_to, dept_id)
    ids = [t.id for t in ts]
    ratings = db.query(Rating).filter(Rating.ticket_id.in_(ids)).all() if ids else []
    by_status = Count(t.status.value for t in ts)
    closed = by_status["done"] + by_status["no_show"]
    by_hour = Count(to_local(t.created_at).hour for t in ts)
    per_service = defaultdict(list)
    for t in ts:
        per_service[t.service.name].append(t)
    pred_err = [abs(t.predicted_wait_min - minutes(t.created_at, t.called_at))
                for t in ts if t.predicted_wait_min is not None and t.called_at]
    return {
        "from": date_from.isoformat(), "to": date_to.isoformat(),
        "total": len(ts), "by_status": dict(by_status),
        "avg_wait_minutes": _avg([minutes(t.created_at, t.called_at) for t in ts]),
        "avg_service_minutes": _avg([minutes(t.serving_at, t.finished_at) for t in ts]),
        "no_show_rate": round(by_status["no_show"] / closed, 3) if closed else None,
        "avg_rating": _avg([r.stars for r in ratings]),
        "ratings_count": len(ratings),
        "sentiment": dict(Count(r.sentiment for r in ratings if r.sentiment)),
        "wait_prediction_mae": _avg(pred_err),
        "by_hour": [{"hour": h, "tickets": by_hour[h]} for h in sorted(by_hour)],
        "peak_hour": by_hour.most_common(1)[0][0] if by_hour else None,
        "by_service": [{"service": n, "tickets": len(v),
                        "avg_wait_minutes": _avg([minutes(t.created_at, t.called_at) for t in v])}
                       for n, v in sorted(per_service.items(), key=lambda kv: -len(kv[1]))],
    }


def staff_performance(db, date_from: date, date_to: date, dept_id: int | None = None) -> list[dict]:
    ts = [t for t in tickets_in(db, date_from, date_to, dept_id) if t.status == S.done and t.served_by]
    ratings = {r.ticket_id: r.stars for r in db.query(Rating).filter(Rating.ticket_id.in_([t.id for t in ts]))} \
        if ts else {}
    per = defaultdict(list)
    for t in ts:
        per[t.served_by].append(t)
    out = []
    for uid, lst in per.items():
        u = db.get(User, uid)
        out.append({"user_id": uid, "name": u.full_name if u else "", "served": len(lst),
                    "avg_service_minutes": _avg([minutes(t.serving_at, t.finished_at) for t in lst]),
                    "avg_rating": _avg([ratings.get(t.id) for t in lst])})
    return sorted(out, key=lambda x: -x["served"])


def ratings_insights(db, date_from: date, date_to: date, dept_id: int | None = None) -> dict:
    ids = [t.id for t in tickets_in(db, date_from, date_to, dept_id)]
    rs = db.query(Rating).filter(Rating.ticket_id.in_(ids)).all() if ids else []
    topics, neg_topics = Count(), Count()
    for r in rs:
        for tp in r.topics or []:
            topics[tp] += 1
            if r.sentiment == "negative":
                neg_topics[tp] += 1
    return {"count": len(rs), "sentiment": dict(Count(r.sentiment for r in rs)),
            "topics": dict(topics), "complaint_topics": dict(neg_topics.most_common()),
            "stars": dict(Count(r.stars for r in rs))}


# ------------------------------------------------------------ لوحة اليوم (الموظف/القسم)
def _today_tickets(db, day, counter=None, dept_id=None):
    q = db.query(Ticket).join(Service, Ticket.service_id == Service.id).filter(Ticket.day == day)
    if counter is not None:
        q = q.filter(Service.id.in_([s.id for s in counter.services]))
    elif dept_id:
        q = q.filter(Service.department_id == dept_id)
    return q.all()


def _pct(a, b):
    return round(100 * a / b) if b else None


def today_dashboard(db, counter=None, dept_id=None) -> dict:
    from datetime import timedelta as td

    from ..config import settings
    from ..models import TicketEvent
    from ..timeutil import local_now, utcnow
    from . import queue

    day = local_now().date()
    ts = _today_tickets(db, day, counter, dept_id)
    ys = _today_tickets(db, day - td(days=1), counter, dept_id)
    mine = [t for t in ts if counter is None or t.counter_id == counter.id]
    ymine = [t for t in ys if counter is None or t.counter_id == counter.id]
    done = [t for t in mine if t.status == S.done]
    no_show = [t for t in mine if t.status == S.no_show]
    waits = [minutes(t.created_at, t.called_at) for t in mine if t.called_at and not t.scheduled_for]
    ywaits = [minutes(t.created_at, t.called_at) for t in ymine if t.called_at and not t.scheduled_for]
    svc = [minutes(t.serving_at, t.finished_at) for t in done]
    ysvc = [minutes(t.serving_at, t.finished_at) for t in ymine if t.status == S.done]
    on_time = [t for t in done if t.called_at and t.serving_at
               and (t.serving_at - t.called_at).total_seconds() <= settings.grace_minutes * 60]
    if counter is not None:
        waiting = queue.callable_for(db, counter)
        active = 1
        target = counter.daily_target
    else:
        waiting = [t for t in ts if t.status == S.waiting]
        from ..models import Counter
        cs = db.query(Counter).filter_by(department_id=dept_id).all() if dept_id else db.query(Counter).all()
        active = max(1, sum(1 for c in cs if c.is_open and not c.is_paused))
        target = sum(c.daily_target for c in cs) or 40
    since = utcnow() - td(minutes=15)
    by_hour = Count(to_local(t.finished_at).hour for t in done)
    morning = sum(v for h, v in by_hour.items() if h < 12)
    services = Count(t.service.name for t in done)
    ids = [t.id for t in done]
    ratings = db.query(Rating).filter(Rating.ticket_id.in_(ids)).order_by(Rating.id.desc()).all() if ids else []
    tmap = {t.id: t for t in done}
    transfers = (db.query(TicketEvent).filter(TicketEvent.action == "transferred",
                                              TicketEvent.ticket_id.in_([t.id for t in ts])).count() if ts else 0)
    avg_wait, avg_svc = _avg(waits), _avg(svc)
    avg_rate = _avg([r.stars for r in ratings])
    clear = round(len(waiting) * (avg_svc or (sum(s.avg_minutes for s in counter.services) / len(counter.services)
                                              if counter is not None and counter.services else 5)) / active)
    res = {
        "date": day.isoformat(), "scope": counter.name if counter is not None else "department",
        "waiting_now": len(waiting), "joined_last_15m": sum(1 for t in ts if t.created_at >= since),
        "done_today": len(done), "daily_target": target, "target_percent": _pct(len(done), target),
        "done_change_percent": (_pct(len(done) - len([t for t in ymine if t.status == S.done]),
                                     len([t for t in ymine if t.status == S.done]))),
        "avg_wait_minutes": avg_wait, "wait_target_minutes": settings.wait_target_minutes,
        "wait_vs_target_percent": _pct((avg_wait or 0) - settings.wait_target_minutes, settings.wait_target_minutes)
        if avg_wait is not None else None,
        "avg_wait_change_percent": _pct((avg_wait or 0) - (_avg(ywaits) or 0), _avg(ywaits))
        if avg_wait is not None and _avg(ywaits) else None,
        "avg_service_minutes": avg_svc,
        "avg_service_change_minutes": round(avg_svc - _avg(ysvc), 1) if avg_svc and _avg(ysvc) else None,
        "fastest_minutes": round(min(svc), 1) if svc else None, "longest_minutes": round(max(svc), 1) if svc else None,
        "call_compliance_percent": _pct(len(on_time), len(done)),
        "attendance_percent": _pct(len(done), len(done) + len(no_show)),
        "no_shows": len(no_show), "transfers": transfers,
        "hourly": [{"hour": h, "done": by_hour[h]} for h in sorted(by_hour)],
        "peak_hour": by_hour.most_common(1)[0][0] if by_hour else None,
        "periods": {"morning": {"done": morning, "percent": _pct(morning, len(done))},
                    "afternoon": {"done": len(done) - morning, "percent": _pct(len(done) - morning, len(done))}},
        "top_services": [{"name": n, "count": c, "percent": _pct(c, len(done))} for n, c in services.most_common(5)],
        "rating": {"avg": avg_rate, "count": len(ratings),
                   "latest": [{"student": " ".join(tmap[r.ticket_id].student.full_name.split()[:2]),
                               "academic_year": tmap[r.ticket_id].student.academic_year,
                               "stars": r.stars, "comment": r.comment} for r in ratings[:3]]},
        "expected_clear_minutes": clear,
    }
    res["recommendation"] = recommend(res)
    return res


def recommend(d: dict) -> str:
    """توصية تلقائية مختصرة من مؤشرات اليوم (قواعد قابلة للتفسير)."""
    tips = []
    w, target = d["avg_wait_minutes"], d["wait_target_minutes"]
    if d["attendance_percent"] is not None and d["attendance_percent"] < 85:
        tips.append("نسبة الغياب عند النداء مرتفعة؛ يُنصح بتفعيل تنبيه «دورك قرّب» مبكرًا.")
    if w is not None and w > target:
        tips.append(f"متوسط الانتظار {w} دقيقة أعلى من المستهدف ({target})؛ يُنصح بفتح شباك إضافي في وقت الذروة.")
    if d["waiting_now"] and d["expected_clear_minutes"] > 60:
        tips.append(f"الطابور الحالي يحتاج حوالي {d['expected_clear_minutes']} دقيقة؛ فكّر في تحويل جزء منه.")
    if not tips:
        tips.append("الأداء اليوم جيد ومعدل الانتظار مستقر. استمر بنفس وتيرة النداء لتصفية الطابور قبل نهاية الدوام.")
    return " ".join(tips)


def today_text(d: dict, title: str) -> list[str]:
    lines = [title, f"التاريخ: {d['date']}",
             f"التذاكر المنجزة: {d['done_today']} من {d['daily_target']} ({d['target_percent'] or 0}%)",
             f"متوسط الانتظار: {d['avg_wait_minutes'] or 0} دقيقة",
             f"متوسط زمن الخدمة: {d['avg_service_minutes'] or 0} دقيقة",
             f"نسبة الحضور عند النداء: {d['attendance_percent'] or 0}%",
             f"الغياب: {d['no_shows']}  |  التحويلات: {d['transfers']}",
             f"في الانتظار الآن: {d['waiting_now']} (متوقع الانتهاء خلال {d['expected_clear_minutes']} دقيقة)",
             f"تقييم الطلاب: {d['rating']['avg'] or '-'} من 5 ({d['rating']['count']} تقييم)"]
    lines += [f"• {s['name']}: {s['count']} ({s['percent']}%)" for s in d["top_services"]]
    lines.append(f"التوصية: {d['recommendation']}")
    return lines


def today_pdf(d: dict, title: str) -> bytes:
    from fpdf import FPDF

    from ..config import settings
    pdf = FPDF()
    pdf.add_page()
    pdf.add_font("ar", "", settings.pdf_font)
    pdf.set_font("ar", size=12)
    pdf.set_text_shaping(use_shaping_engine=True, direction="rtl", script="arab", language="ar")
    for i, line in enumerate(today_text(d, title)):
        pdf.set_font("ar", size=16 if i == 0 else 12)
        pdf.multi_cell(0, 9, line, align="R", new_x="LMARGIN", new_y="NEXT")
    return bytes(pdf.output())
