"""المرحلة 6: لوحة الموظف — فتح الشباك، الإيقاف المؤقت، الاستدعاء، وقائمة الطابور بالفلاتر والبحث."""
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from scq_ai.text import norm

from ..db import get_db
from ..deps import staff_only
from ..models import MANAGER_ROLES, Counter, Ticket, User, hash_nid
from ..schemas import CounterOut, StaffTicketOut
from ..services import queue
from ..services.notify import dispatch
from .common import counter_out, get_or_404, ticket_out

router = APIRouter(prefix="/counters", tags=["counters"])
FILTERS = ("all", "called", "waiting", "priority", "absent")


@router.get("", response_model=list[CounterOut])
def my_counters(department_id: int | None = Query(None), db: Session = Depends(get_db),
                u: User = Depends(staff_only)):
    q = db.query(Counter)
    if u.role not in MANAGER_ROLES:
        q = q.filter(Counter.department_id == u.department_id)
    elif department_id:
        q = q.filter(Counter.department_id == department_id)
    return [counter_out(db, c) for c in q.order_by(Counter.id)]


@router.get("/mine", response_model=CounterOut | None)
def mine(db: Session = Depends(get_db), u: User = Depends(staff_only)):
    c = db.query(Counter).filter_by(operator_id=u.id, is_open=True).first()
    return counter_out(db, c) if c else None


def _run(fn, counter_id, bg, db, u, *args):
    c, out = get_or_404(db, Counter, counter_id, "الشباك غير موجود"), []
    res = fn(db, c, u, *args, out=out)
    db.commit()
    dispatch(out, bg)
    return c, res


@router.post("/{counter_id}/open", response_model=CounterOut)
def open_(counter_id: int, bg: BackgroundTasks, db: Session = Depends(get_db), u: User = Depends(staff_only)):
    return counter_out(db, _run(queue.open_counter, counter_id, bg, db, u)[0])


@router.post("/{counter_id}/close", response_model=CounterOut)
def close(counter_id: int, bg: BackgroundTasks, db: Session = Depends(get_db), u: User = Depends(staff_only)):
    return counter_out(db, _run(queue.close_counter, counter_id, bg, db, u)[0])


@router.post("/{counter_id}/pause", response_model=CounterOut)
def pause(counter_id: int, bg: BackgroundTasks, db: Session = Depends(get_db), u: User = Depends(staff_only)):
    """«إيقاف مؤقت للشباك»."""
    return counter_out(db, _run(queue.set_paused, counter_id, bg, db, u, True)[0])


@router.post("/{counter_id}/resume", response_model=CounterOut)
def resume(counter_id: int, bg: BackgroundTasks, db: Session = Depends(get_db), u: User = Depends(staff_only)):
    return counter_out(db, _run(queue.set_paused, counter_id, bg, db, u, False)[0])


@router.post("/{counter_id}/call-next", response_model=StaffTicketOut | None)
def call_next(counter_id: int, bg: BackgroundTasks, db: Session = Depends(get_db), u: User = Depends(staff_only)):
    _, t = _run(queue.call_next, counter_id, bg, db, u)
    return ticket_out(db, t, staff=True) if t else None


@router.post("/{counter_id}/call/{ticket_id}", response_model=StaffTicketOut)
def call_specific(counter_id: int, ticket_id: int, bg: BackgroundTasks, db: Session = Depends(get_db),
                  u: User = Depends(staff_only)):
    """«نداء فوري» لتذكرة محددة."""
    _, t = _run(queue.call_ticket, counter_id, bg, db, u, ticket_id)
    return ticket_out(db, t, staff=True)


@router.get("/{counter_id}/queue", response_model=list[StaffTicketOut])
def counter_queue(counter_id: int, filter: str = Query("all"), q: str | None = None,
                  db: Session = Depends(get_db), u: User = Depends(staff_only)):
    """«إدارة الطابور المباشر»: فلاتر (الكل/قيد الاستدعاء/في الانتظار/أولوية ومحوّلة/متأخر وغياب) + بحث."""
    if filter not in FILTERS:
        raise HTTPException(422, f"الفلتر: {', '.join(FILTERS)}")
    c = get_or_404(db, Counter, counter_id, "الشباك غير موجود")
    if not queue.can_use_department(u, c.department_id):
        raise HTTPException(403, "هذا الشباك يتبع قسمًا آخر")
    cur = queue.current_of(db, c)
    rows = [ticket_out(db, t, staff=True) for t in ([cur] if cur else []) + queue.callable_for(db, c)]
    if filter == "called":
        rows = [r for r in rows if r.status in ("called", "serving")]
    elif filter == "waiting":
        rows = [r for r in rows if r.status == "waiting"]
    elif filter == "priority":
        rows = [r for r in rows if r.priority or r.transferred]
    elif filter == "absent":
        # نودي عليه أكثر من مرة، أو فاته الدور ورجع لآخر الطابور
        rows = [r for r in rows if r.call_count >= 2 or (r.status == "waiting" and r.call_count >= 1)]
    if q:
        qn, qh = norm(q), hash_nid(q.strip()) if q.strip().isdigit() and len(q.strip()) == 14 else None
        keep = []
        for r in rows:
            t = db.get(Ticket, r.id)
            hay = norm(f"{r.number} {r.student_name} {r.student_code} {r.service_name}")
            if qn in hay or (qh and t.student.nid_hash == qh):
                keep.append(r)
        rows = keep
    return rows
