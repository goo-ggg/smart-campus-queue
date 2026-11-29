"""قلب النظام: الحجز (فوري أو بموعد)، الترتيب، الاستدعاء، مهلة الحضور، التحويل، المتابعة الحية."""
import secrets
from collections import Counter as Count
from datetime import datetime, time, timedelta, timezone
from math import ceil, floor
from zoneinfo import ZoneInfo

from sqlalchemy.exc import IntegrityError

from ..config import settings
from ..errors import AppError
from ..models import (ACTIVE_TICKET, MANAGER_ROLES, Counter, DailySequence, Holiday, RequestStatus, Service,
                      ServiceRequest, Ticket, TicketEvent, TicketStatus, User)
from ..timeutil import local_now, to_local, utcnow
from .notify import notify, notify_student, push_dept

S = TicketStatus
EARLY_CALL_MINUTES = 10       # صاحب الموعد يدخل الطابور قبل موعده بـ 10 دقائق
DEFAULT_HOURS = [(time(9), time(14))]
NOT_ENROLLED = ("منقطع", "مفصول", "محول منها", "مستنفد", "موقوف")


def today():
    return local_now().date()


def _tz():
    return ZoneInfo(settings.timezone)


def _utc(dt_local: datetime) -> datetime:
    return dt_local.astimezone(timezone.utc).replace(tzinfo=None)


def log_event(db, t: Ticket, action: str, actor: User | None = None, note: str | None = None):
    db.add(TicketEvent(ticket_id=t.id, action=action, actor_id=actor.id if actor else None, note=note))


# ------------------------------------------------------------------ المواعيد
def hours_for(dept, weekday: int):
    if not dept.hours:
        return DEFAULT_HOURS
    return [(h.opens, h.closes) for h in dept.hours if h.weekday == weekday]


def department_open(db, dept, now=None) -> bool:
    """مفتوح الآن؟ (لا مواعيد مسجّلة = مفتوح دائمًا للتجربة)."""
    now = now or local_now()
    if db.query(Holiday).filter_by(day=now.date()).first():
        return False
    if not dept.hours:
        return True
    t = now.time()
    return any(o <= t < c for o, c in hours_for(dept, now.weekday()))


def closing_time(dept, day) -> datetime:
    """صلاحية التذكرة: حتى نهاية مواعيد القسم في يومها."""
    hrs = hours_for(dept, day.weekday()) if dept.hours else []
    end = max((c for _, c in hrs), default=time(23, 59))
    return datetime.combine(day, end, _tz())


# ------------------------------------------------------------------ الشروط
def eligibility(student, service: Service) -> dict:
    items, ok = [], True
    for c in service.conditions or []:
        kind, label = c.get("type"), c.get("label", "")
        if kind == "enrolled":
            passed = not any(w in (student.enrollment_status or "") for w in NOT_ENROLLED)
        elif kind == "years":
            passed = student.academic_year in c.get("years", [])
        else:
            items.append({"label": label, "status": "manual"})  # يتحقق منه الموظف
            continue
        items.append({"label": label, "status": "verified" if passed else "failed"})
        ok = ok and passed
    return {"eligible": ok, "conditions": items}


def require_eligible(student, service):
    e = eligibility(student, service)
    if not e["eligible"]:
        failed = "، ".join(i["label"] for i in e["conditions"] if i["status"] == "failed")
        raise AppError(409, f"لا تنطبق عليك شروط الخدمة: {failed}")


# ------------------------------------------------------------------ الطابور
def queue_for(db, service_ids, day=None) -> list[Ticket]:
    ids = list(service_ids)
    if not ids:
        return []
    return (db.query(Ticket)
            .filter(Ticket.day == (day or today()), Ticket.status == S.waiting, Ticket.service_id.in_(ids))
            .order_by(Ticket.priority.desc(), Ticket.queue_key.asc(), Ticket.id.asc()).all())


def callable_for(db, counter: Counter) -> list[Ticket]:
    """من يمكن لهذا الشباك استدعاؤه الآن: خدماته، ومن لم يختر شباكًا آخر، وأصحاب المواعيد عند اقترابها."""
    limit = utcnow() + timedelta(minutes=EARLY_CALL_MINUTES)
    return [t for t in queue_for(db, [s.id for s in counter.services])
            if (t.preferred_counter_id in (None, counter.id)) and (t.scheduled_for is None or t.scheduled_for <= limit)]


def position(db, t: Ticket) -> int:
    if t.status != S.waiting:
        return 0
    q = queue_for(db, [t.service_id], t.day)
    return next((i for i, x in enumerate(q) if x.id == t.id), len(q))


def open_counters(db, service_id: int) -> int:
    return (db.query(Counter).join(Counter.services)
            .filter(Counter.is_open.is_(True), Counter.is_paused.is_(False), Service.id == service_id).count())


def estimate(db, service: Service, ahead: int, single_counter: bool = False) -> dict:
    from ..ai_bridge import predict_wait
    oc = 1 if single_counter else open_counters(db, service.id)
    rule = ahead * service.avg_minutes / max(1, oc)
    ml = None if single_counter else predict_wait(service, ahead, oc, local_now())
    m = ml if ml is not None else rule
    return {"ahead": ahead, "open_counters": oc, "minutes": round(m, 1),
            "range": [floor(m * 0.8), ceil(m * 1.2)], "method": "ml" if ml is not None else "rule"}


def counters_for_service(db, service: Service) -> list[dict]:
    """الشبابيك المتاحة للخدمة + التوجيه الذكي لأسرع شباك."""
    shared = [t for t in queue_for(db, [service.id]) if t.preferred_counter_id is None]
    rows = []
    cs = db.query(Counter).join(Counter.services).filter(Service.id == service.id).order_by(Counter.id).all()
    active = [c for c in cs if c.is_open and not c.is_paused]
    for c in cs:
        mine = db.query(Ticket).filter(Ticket.day == today(), Ticket.status == S.waiting,
                                       Ticket.preferred_counter_id == c.id).count()
        status = "closed" if not c.is_open else "paused" if c.is_paused else "busy" if current_of(db, c) else "available"
        waiting = mine + (len(shared) / len(active) if c in active and active else 0)
        rows.append({"id": c.id, "name": c.name, "status": status,
                     "operator": c.operator.full_name if c.operator else None,
                     "waiting": round(waiting), "avg_wait_minutes": round(waiting * service.avg_minutes),
                     "recommended": False})
    usable = [r for r in rows if r["status"] in ("available", "busy")]
    if usable:
        best = min(usable, key=lambda r: (r["avg_wait_minutes"], r["status"] != "available"))
        best["recommended"] = True
    return rows


def slots(db, service: Service, day) -> list[dict]:
    """فترات الحجز المسبق (نصف الطاقة فقط للمواعيد، والباقي للحضور الفوري)."""
    dept = service.department
    if not dept.is_active or db.query(Holiday).filter_by(day=day).first():
        return []
    n = max(1, db.query(Counter).join(Counter.services).filter(Service.id == service.id).count())
    step = timedelta(minutes=settings.slot_minutes)
    cap = max(1, int(n * settings.slot_minutes / service.avg_minutes * 0.5))
    booked = Count(t.scheduled_for for t in db.query(Ticket).filter(
        Ticket.service_id == service.id, Ticket.day == day, Ticket.scheduled_for.isnot(None),
        Ticket.status != S.cancelled))
    now, out = local_now(), []
    for o, c in hours_for(dept, day.weekday()):
        start, end = datetime.combine(day, o, _tz()), datetime.combine(day, c, _tz())
        while start + step <= end:
            if start > now + timedelta(minutes=5):
                b = booked.get(_utc(start), 0)
                out.append({"start": start.strftime("%H:%M"), "end": (start + step).strftime("%H:%M"),
                            "capacity": cap, "booked": b, "available": b < cap, "recommended": False})
            start += step
    free = [s for s in out if s["available"]]
    if free:
        min(free, key=lambda s: s["booked"])["recommended"] = True  # أقل فترة ازدحامًا
    return out


def _next_seq(db, service: Service, day) -> int:
    for _ in range(3):
        row = (db.query(DailySequence).filter_by(service_id=service.id, day=day)
               .with_for_update().one_or_none())
        if row:
            row.last += 1
            return row.last
        try:
            with db.begin_nested():
                db.add(DailySequence(service_id=service.id, day=day, last=1))
            return 1
        except IntegrityError:
            continue
    raise AppError(503, "ضغط على النظام، حاول مرة أخرى")


def expire_past_days(db, student_id: int | None = None) -> int:
    """التذاكر صالحة ليومها فقط."""
    q = db.query(Ticket).filter(Ticket.day < today(), Ticket.status.in_(ACTIVE_TICKET))
    if student_id:
        q = q.filter(Ticket.student_id == student_id)
    n = 0
    for t in q:
        t.status, t.finished_at = S.cancelled, utcnow()
        log_event(db, t, "expired")
        n += 1
    return n


# ------------------------------------------------------------------ الحجز
def book(db, student, service_id: int, out=None, priority=False, source="app",
         counter_id: int | None = None, slot_date=None, slot_time: str | None = None) -> Ticket:
    s = db.get(Service, service_id)
    if not s or not s.is_active or not s.department.is_active:
        raise AppError(404, "الخدمة غير متاحة")
    require_eligible(student, s)
    expire_past_days(db, student.id)
    if db.query(Ticket).filter(Ticket.student_id == student.id, Ticket.status.in_(ACTIVE_TICKET)).first():
        raise AppError(409, "لديك تذكرة نشطة بالفعل")

    scheduled = None
    if slot_time:
        d = slot_date or today()
        if d < today() or d > today() + timedelta(days=14):
            raise AppError(422, "تاريخ الموعد غير متاح")
        slot = next((x for x in slots(db, s, d) if x["start"] == slot_time), None)
        if not slot or not slot["available"]:
            raise AppError(409, "الفترة المختارة غير متاحة، اختر فترة أخرى")
        scheduled = _utc(datetime.combine(d, time.fromisoformat(slot_time), _tz()))
    else:
        d = today()
        if not department_open(db, s.department):
            raise AppError(409, "القسم مغلق الآن (خارج مواعيد العمل أو إجازة)")

    counter = None
    if counter_id:
        counter = db.get(Counter, counter_id)
        if not counter or s not in counter.services:
            raise AppError(422, "هذا الشباك لا يقدّم الخدمة")
        if not counter.is_open:
            raise AppError(409, "هذا الشباك مغلق الآن")

    if s.daily_limit and db.query(Ticket).filter(
            Ticket.service_id == s.id, Ticket.day == d, Ticket.status != S.cancelled).count() >= s.daily_limit:
        raise AppError(409, "اكتمل الحد اليومي لهذه الخدمة، جرّب يومًا آخر")

    q = queue_for(db, [s.id], d)
    ahead = sum(1 for x in q if x.priority) if priority else len(q)
    est = estimate(db, s, ahead, single_counter=bool(counter))
    seq = _next_seq(db, s, d)
    now = utcnow()
    t = Ticket(number=f"{s.prefix}-{seq:03d}", seq=seq, day=d, student_id=student.id, service_id=s.id,
               priority=priority, source=source, qr_token=secrets.token_urlsafe(16),
               queue_key=scheduled or now, scheduled_for=scheduled, preferred_counter_id=counter_id,
               created_at=now, ahead_at_booking=None if scheduled else ahead,
               open_counters_at_booking=est["open_counters"], predicted_wait_min=None if scheduled else est["minutes"])
    req = (db.query(ServiceRequest)
           .filter(ServiceRequest.student_id == student.id, ServiceRequest.service_id == s.id,
                   ServiceRequest.status.in_([RequestStatus.submitted, RequestStatus.under_review,
                                              RequestStatus.needs_changes, RequestStatus.ready]))
           .order_by(ServiceRequest.id.desc()).first())
    t.request_id = req.id if req else None  # ربط التذكرة بالمستندات المرفوعة مسبقًا
    db.add(t)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise AppError(409, "لديك تذكرة نشطة بالفعل")
    log_event(db, t, "booked", note=source)
    if scheduled:
        msg = f"تذكرتك {t.number} لخدمة {s.name} بموعد {to_local(scheduled).strftime('%Y-%m-%d %H:%M')}."
    else:
        msg = f"تذكرتك {t.number} لخدمة {s.name}. أمامك {ahead}، والانتظار المتوقع {est['minutes']:.0f} دقيقة."
    notify_student(db, out, student, "تم حجز دورك", msg, "booked")
    _peak_alert(db, s.department, out)
    push_dept(out, s.department_id)
    return t


def _peak_alert(db, dept, out):
    waiting = len(queue_for(db, [x.id for x in dept.services]))
    if waiting == settings.peak_alert_threshold + 1:
        for c in dept.counters:
            if c.is_open and c.operator and c.operator.pref("peak_alert"):
                notify(db, out, c.operator, "تنبيه وقت الذروة",
                       f"عدد المنتظرين في {dept.name} تجاوز {settings.peak_alert_threshold}.", "peak")


def cancel(db, t: Ticket, out=None, actor=None):
    if t.status not in (S.waiting, S.called):
        raise AppError(409, "لا يمكن إلغاء هذه التذكرة")
    t.status, t.finished_at = S.cancelled, utcnow()
    log_event(db, t, "cancelled", actor)
    push_dept(out, t.service.department_id)


def postpone(db, t: Ticket, out=None, actor=None):
    if t.status != S.waiting:
        raise AppError(409, "التأجيل متاح فقط أثناء الانتظار")
    if t.scheduled_for:
        raise AppError(409, "التذكرة بموعد مسبق: ألغِها واحجز موعدًا آخر")
    if t.requeue_count >= settings.max_requeues:
        raise AppError(409, "استخدمت التأجيل المسموح به")
    t.queue_key, t.requeue_count, t.near_notified = utcnow(), t.requeue_count + 1, False
    log_event(db, t, "postponed", actor)
    push_dept(out, t.service.department_id)


def arrive(db, t: Ticket, code: str | None, actor=None):
    """«تأكيد الوصول للصالة» — بمسح كود الصالة إن كان مفعّلًا."""
    if t.status not in (S.waiting, S.called):
        raise AppError(409, "التذكرة غير نشطة")
    if t.day != today():
        raise AppError(409, "موعد التذكرة ليس اليوم")
    expected = t.service.department.checkin_code
    if expected and code != expected:
        raise AppError(400, "امسح كود QR الموجود في صالة الانتظار")
    t.arrived_at = utcnow()
    log_event(db, t, "arrived", actor)


# ------------------------------------------------------------------ الشباك
def can_use_department(user: User, dept_id: int) -> bool:
    return user.role in MANAGER_ROLES or user.department_id == dept_id


def open_counter(db, counter: Counter, user: User, out=None):
    if not can_use_department(user, counter.department_id):
        raise AppError(403, "هذا الشباك يتبع قسمًا آخر")
    if counter.is_open and counter.operator_id not in (None, user.id):
        raise AppError(409, "الشباك مفتوح مع موظف آخر")
    other = db.query(Counter).filter(Counter.operator_id == user.id, Counter.id != counter.id,
                                     Counter.is_open.is_(True)).first()
    if other:
        raise AppError(409, f"أنت تعمل بالفعل على {other.name}")
    counter.is_open, counter.is_paused, counter.operator_id = True, False, user.id
    push_dept(out, counter.department_id)


def close_counter(db, counter: Counter, user: User, out=None):
    if counter.operator_id != user.id and user.role not in MANAGER_ROLES:
        raise AppError(403, "لا تملك إغلاق هذا الشباك")
    if current_of(db, counter):
        raise AppError(409, "أنهِ التذكرة الحالية قبل إغلاق الشباك")
    counter.is_open, counter.is_paused, counter.operator_id = False, False, None
    push_dept(out, counter.department_id)


def set_paused(db, counter: Counter, user: User, paused: bool, out=None):
    """إيقاف مؤقت: الشباك يظل باسم الموظف لكن لا يستدعي ولا يُحسب في وقت الانتظار."""
    _check_operator(counter, user, allow_paused=True)
    counter.is_paused = paused
    push_dept(out, counter.department_id)


def _check_operator(counter: Counter, user: User, allow_paused=False):
    if not counter.is_open or counter.operator_id != user.id:
        raise AppError(403, "هذا الشباك غير مفتوح باسمك")
    if counter.is_paused and not allow_paused:
        raise AppError(409, "الشباك في إيقاف مؤقت")


def current_of(db, counter: Counter) -> Ticket | None:
    return db.query(Ticket).filter(Ticket.counter_id == counter.id,
                                   Ticket.status.in_([S.called, S.serving])).first()


def _absent(db, t: Ticket, actor, out):
    dept = t.service.department_id
    if t.requeue_count < settings.max_requeues:
        t.status, t.requeue_count = S.waiting, t.requeue_count + 1
        t.queue_key, t.counter_id, t.called_at, t.near_notified = utcnow(), None, None, False
        log_event(db, t, "requeued", actor)
        notify_student(db, out, t.student, "فاتك الدور",
                       f"تم نقل تذكرتك {t.number} لآخر الطابور. هذه آخر فرصة.", "requeued")
    else:
        t.status, t.finished_at = S.no_show, utcnow()
        log_event(db, t, "no_show", actor)
        notify_student(db, out, t.student, "تم إلغاء التذكرة", f"التذكرة {t.number} أُلغيت لعدم الحضور.", "no_show")
    push_dept(out, dept)


def expire_called(db, dept_id: int, out=None) -> list[Ticket]:
    limit = utcnow() - timedelta(minutes=settings.grace_minutes)
    ts = (db.query(Ticket).join(Counter, Ticket.counter_id == Counter.id)
          .filter(Counter.department_id == dept_id, Ticket.status == S.called, Ticket.called_at < limit).all())
    for t in ts:
        _absent(db, t, None, out)
    return ts


def _near(db, service_ids, out):
    n = settings.near_turn_position
    for sid in service_ids:
        for t in queue_for(db, [sid])[:n]:
            if not t.near_notified and t.scheduled_for is None:
                t.near_notified = True
                notify_student(db, out, t.student, "دورك قرّب",
                               f"تذكرتك {t.number}: باقي أقل من {n} أشخاص، اقترب من المكتب.", "near")


def _call(db, counter: Counter, user: User, t: Ticket, out):
    t.status, t.counter_id, t.called_at = S.called, counter.id, utcnow()
    t.call_count += 1
    log_event(db, t, "called", user, counter.name)
    notify_student(db, out, t.student, "حان دورك",
                   f"توجه إلى {counter.name} الآن — التذكرة {t.number}. مهلة الحضور {settings.grace_minutes} دقائق.",
                   "called")
    db.flush()
    _near(db, [s.id for s in counter.services], out)
    push_dept(out, counter.department_id)
    if out is not None:  # إعلان على شاشة العرض
        out.append(("ws", f"dept:{counter.department_id}",
                    {"type": "called", "number": t.number, "counter": counter.name}))
    return t


def _before_call(db, counter: Counter, user: User, out):
    _check_operator(counter, user)
    cur = current_of(db, counter)
    if cur:
        raise AppError(409, f"أنهِ التذكرة الحالية {cur.number} أولًا")
    expire_called(db, counter.department_id, out)
    if not counter.services:
        raise AppError(409, "لا توجد خدمات مرتبطة بهذا الشباك")


def call_next(db, counter: Counter, user: User, out=None) -> Ticket | None:
    _before_call(db, counter, user, out)
    q = callable_for(db, counter)
    return _call(db, counter, user, q[0], out) if q else None


def call_ticket(db, counter: Counter, user: User, ticket_id: int, out=None) -> Ticket:
    """«نداء فوري» لتذكرة بعينها خارج الترتيب (حالة خاصة) — يُسجَّل في السجل."""
    _before_call(db, counter, user, out)
    t = db.get(Ticket, ticket_id)
    if not t or t.status != S.waiting or t.day != today() or t.service not in counter.services:
        raise AppError(409, "لا يمكن استدعاء هذه التذكرة من هذا الشباك")
    return _call(db, counter, user, t, out)


def _own(t: Ticket, user: User):
    if not t.counter or t.counter.operator_id != user.id:
        raise AppError(403, "التذكرة ليست على شباكك")


def serve(db, t: Ticket, user: User, qr_token: str | None = None, out=None):
    _own(t, user)
    if t.status != S.called:
        raise AppError(409, "التذكرة ليست في حالة استدعاء")
    if qr_token is not None and qr_token != t.qr_token:
        raise AppError(400, "رمز QR لا يطابق التذكرة")
    t.status, t.serving_at, t.checked_in_at = S.serving, utcnow(), utcnow()
    log_event(db, t, "serving", user)
    push_dept(out, t.service.department_id)


def finish(db, t: Ticket, user: User, note: str | None = None, out=None):
    _own(t, user)
    if t.status != S.serving:
        raise AppError(409, "ابدأ الخدمة أولًا")
    t.status, t.finished_at, t.served_by = S.done, utcnow(), user.id
    log_event(db, t, "done", user, note)
    notify_student(db, out, t.student, "تمت الخدمة", f"شكرًا! قيّم خدمتك للتذكرة {t.number}.", "done")
    push_dept(out, t.service.department_id)


def mark_absent(db, t: Ticket, user: User, out=None):
    _own(t, user)
    if t.status != S.called:
        raise AppError(409, "يمكن تسجيل الغياب فقط بعد الاستدعاء")
    _absent(db, t, user, out)


def recall(db, t: Ticket, user: User, out=None):
    _own(t, user)
    if t.status != S.called:
        raise AppError(409, "التذكرة ليست في حالة استدعاء")
    t.called_at = utcnow()
    t.call_count += 1
    log_event(db, t, "recalled", user)
    notify_student(db, out, t.student, "تذكير: حان دورك", f"توجه إلى {t.counter.name} — {t.number}.", "called")
    push_dept(out, t.service.department_id)
    if out is not None:
        out.append(("ws", f"dept:{t.service.department_id}",
                    {"type": "called", "number": t.number, "counter": t.counter.name}))


def transfer(db, t: Ticket, user: User, service_id: int | None = None, counter_id: int | None = None, out=None):
    """تحويل لخدمة أخرى أو شباك آخر مع الاحتفاظ بأقدمية الطالب."""
    _own(t, user)
    if t.status not in (S.called, S.serving):
        raise AppError(409, "لا يمكن تحويل هذه التذكرة")
    new = db.get(Service, service_id) if service_id else t.service
    if not new or not new.is_active:
        raise AppError(404, "الخدمة غير متاحة")
    target = None
    if counter_id:
        target = db.get(Counter, counter_id)
        if not target or new not in target.services or target.id == t.counter_id:
            raise AppError(422, "الشباك المحدد لا يقدّم هذه الخدمة")
    old_dept = t.service.department_id
    t.service_id, t.status, t.preferred_counter_id = new.id, S.waiting, target.id if target else None
    t.counter_id = t.called_at = t.serving_at = None
    t.near_notified = False
    db.flush()
    db.refresh(t)
    log_event(db, t, "transferred", user, target.name if target else new.name)
    where = target.name if target else f"خدمة {new.name}"
    notify_student(db, out, t.student, "تم تحويل تذكرتك", f"تذكرتك {t.number} حُوّلت إلى {where} بنفس أولويتك.",
                   "transferred")
    for c in ([target] if target else [c for c in new.department.counters if new in c.services]):
        if c.is_open and c.operator and c.operator_id != user.id and c.operator.pref("transfer_alert"):
            notify(db, out, c.operator, "تذكرة محوّلة إليك", f"التذكرة {t.number} حُوّلت إلى شباكك.", "transfer")
    push_dept(out, old_dept)
    push_dept(out, new.department_id)


# ------------------------------------------------------------------ المتابعة الحية
def live(db, t: Ticket) -> dict:
    dept = t.service.department
    serving = []
    for c in dept.counters:
        cur = current_of(db, c)
        if cur:
            serving.append({"counter": c.name, "number": cur.number, "status": cur.status.value})
    q = queue_for(db, [t.service_id], t.day)
    pos = position(db, t)
    est = estimate(db, t.service, pos, single_counter=bool(t.preferred_counter_id))
    base = max(t.ahead_at_booking or 0, pos, 1)
    return {
        "number": t.number, "status": t.status.value, "position": pos,
        "progress_percent": 100 if t.status != S.waiting else round(100 * (1 - pos / base)),
        "now_serving": serving,
        "next_number": q[0].number if q else None,
        "previous_number": q[pos - 1].number if t.status == S.waiting and pos > 0 else None,
        "estimated_minutes": est["minutes"] if t.status == S.waiting else 0, "estimated_range": est["range"],
        "counter": (t.counter or t.preferred_counter).name if (t.counter or t.preferred_counter) else None,
        "valid_until": closing_time(dept, t.day).strftime("%H:%M"),
    }
