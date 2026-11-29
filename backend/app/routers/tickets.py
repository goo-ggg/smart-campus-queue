"""المرحلتان 4 و6: التذاكر (الطالب، الكشك، الموظف)."""
import hmac
import io

import qrcode
from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session

from ..ai_bridge import analyze_sentiment as analyze
from ..config import settings
from ..db import get_db
from ..deps import staff_only, student_only
from ..models import ACTIVE_TICKET, Rating, Student, Ticket, TicketStatus, User, hash_nid
from ..schemas import (ArriveIn, BookIn, FinishIn, KioskBookIn, RatingIn, ServeIn, StaffTicketOut, TicketOut,
                       TransferIn)
from ..services import queue
from ..services.notify import dispatch
from .common import get_or_404, ticket_out

router = APIRouter(tags=["tickets"])


def _mine(db, ticket_id: int, u: User) -> Ticket:
    t = get_or_404(db, Ticket, ticket_id, "التذكرة غير موجودة")
    if t.student_id != u.student_id:
        raise HTTPException(404, "التذكرة غير موجودة")
    return t


def _staff_ticket(db, ticket_id: int, u: User) -> Ticket:
    t = get_or_404(db, Ticket, ticket_id, "التذكرة غير موجودة")
    if not queue.can_use_department(u, t.service.department_id):
        raise HTTPException(403, "التذكرة تتبع قسمًا آخر")
    return t


# ------------------------------------------------------------ الطالب
@router.post("/tickets", response_model=TicketOut, status_code=201)
def book(body: BookIn, bg: BackgroundTasks, db: Session = Depends(get_db), u: User = Depends(student_only)):
    out = []
    t = queue.book(db, u.student, body.service_id, out, counter_id=body.counter_id,
                   slot_date=body.slot_date, slot_time=body.slot_time)
    db.commit()
    dispatch(out, bg)
    return ticket_out(db, t, owner=True)


@router.get("/tickets/current", response_model=TicketOut | None)
def current(db: Session = Depends(get_db), u: User = Depends(student_only)):
    t = db.query(Ticket).filter(Ticket.student_id == u.student_id, Ticket.status.in_(ACTIVE_TICKET)).first()
    return ticket_out(db, t, owner=True) if t else None


@router.get("/tickets/mine", response_model=list[TicketOut])
def history(limit: int = Query(20, le=100), offset: int = 0, db: Session = Depends(get_db),
            u: User = Depends(student_only)):
    ts = (db.query(Ticket).filter_by(student_id=u.student_id).order_by(Ticket.id.desc())
          .offset(offset).limit(limit).all())
    return [ticket_out(db, t, owner=True) for t in ts]


@router.get("/tickets/{ticket_id}/live")
def live(ticket_id: int, db: Session = Depends(get_db), u: User = Depends(student_only)):
    """«متابعة الدور الحية»: الآن يُخدم، التالي، السابق لك، مكانك، ونسبة التقدم."""
    return queue.live(db, _mine(db, ticket_id, u))


@router.post("/tickets/{ticket_id}/arrive", response_model=TicketOut)
def arrive(ticket_id: int, body: ArriveIn, db: Session = Depends(get_db), u: User = Depends(student_only)):
    """«تأكيد الوصول للصالة»."""
    t = _mine(db, ticket_id, u)
    queue.arrive(db, t, body.code, u)
    db.commit()
    return ticket_out(db, t, owner=True)


@router.get("/tickets/{ticket_id}/qr.png")
def qr_png(ticket_id: int, db: Session = Depends(get_db), u: User = Depends(student_only)):
    t = _mine(db, ticket_id, u)
    buf = io.BytesIO()
    qrcode.make(t.qr_token).save(buf, format="PNG")
    return Response(buf.getvalue(), media_type="image/png", headers={"Cache-Control": "no-store"})


@router.post("/tickets/{ticket_id}/cancel", response_model=TicketOut)
def cancel(ticket_id: int, bg: BackgroundTasks, db: Session = Depends(get_db), u: User = Depends(student_only)):
    t, out = _mine(db, ticket_id, u), []
    queue.cancel(db, t, out, u)
    db.commit()
    dispatch(out, bg)
    return ticket_out(db, t, owner=True)


@router.post("/tickets/{ticket_id}/postpone", response_model=TicketOut)
def postpone(ticket_id: int, bg: BackgroundTasks, db: Session = Depends(get_db), u: User = Depends(student_only)):
    t, out = _mine(db, ticket_id, u), []
    queue.postpone(db, t, out, u)
    db.commit()
    dispatch(out, bg)
    return ticket_out(db, t, owner=True)


@router.post("/tickets/{ticket_id}/rating", status_code=201)
def rate(ticket_id: int, body: RatingIn, db: Session = Depends(get_db), u: User = Depends(student_only)):
    t = _mine(db, ticket_id, u)
    if t.status != TicketStatus.done:
        raise HTTPException(409, "التقييم متاح بعد انتهاء الخدمة فقط")
    if db.query(Rating).filter_by(ticket_id=t.id).first():
        raise HTTPException(409, "تم التقييم بالفعل")
    a = analyze(body.comment, body.stars)
    db.add(Rating(ticket_id=t.id, stars=body.stars, comment=body.comment.strip(), sentiment=a["label"],
                  sentiment_score=a["score"], topics=a["topics"]))
    db.commit()
    return {"detail": "شكرًا على تقييمك", "sentiment": a["label"], "topics": a["topics"]}


# ------------------------------------------------------------ الكشك (للطلاب بدون موبايل)
@router.post("/kiosk/tickets", response_model=TicketOut, status_code=201)
def kiosk_book(body: KioskBookIn, bg: BackgroundTasks, db: Session = Depends(get_db),
               x_kiosk_key: str = Header(...)):
    if not hmac.compare_digest(x_kiosk_key, settings.kiosk_key):
        raise HTTPException(401, "جهاز غير مصرح")
    st = db.query(Student).filter_by(code=body.code.strip()).one_or_none()
    if not st or st.nid_hash != hash_nid(body.national_id):
        raise HTTPException(400, "البيانات غير مطابقة لكشف الكلية")
    out = []
    t = queue.book(db, st, body.service_id, out, source="kiosk")
    db.commit()
    dispatch(out, bg)
    return ticket_out(db, t, owner=True)  # الكشك يطبع الرقم والـ QR


# ------------------------------------------------------------ الموظف
@router.get("/tickets/by-qr/{token}", response_model=StaffTicketOut)
def by_qr(token: str, db: Session = Depends(get_db), u: User = Depends(staff_only)):
    t = db.query(Ticket).filter_by(qr_token=token).one_or_none()
    if not t:
        raise HTTPException(404, "التذكرة غير موجودة")
    if not queue.can_use_department(u, t.service.department_id):
        raise HTTPException(403, "التذكرة تتبع قسمًا آخر")
    return ticket_out(db, t, staff=True)


def _staff_action(fn):
    def endpoint(ticket_id: int, bg: BackgroundTasks, db: Session, u: User, *args):
        t, out = _staff_ticket(db, ticket_id, u), []
        fn(db, t, u, *args, out=out)
        db.commit()
        dispatch(out, bg)
        return ticket_out(db, t, staff=True)
    return endpoint


@router.post("/tickets/{ticket_id}/serve", response_model=StaffTicketOut)
def serve(ticket_id: int, body: ServeIn, bg: BackgroundTasks, db: Session = Depends(get_db),
          u: User = Depends(staff_only)):
    return _staff_action(queue.serve)(ticket_id, bg, db, u, body.qr_token)


@router.post("/tickets/{ticket_id}/finish", response_model=StaffTicketOut)
def finish(ticket_id: int, body: FinishIn, bg: BackgroundTasks, db: Session = Depends(get_db),
           u: User = Depends(staff_only)):
    return _staff_action(queue.finish)(ticket_id, bg, db, u, body.note)


@router.post("/tickets/{ticket_id}/absent", response_model=StaffTicketOut)
def absent(ticket_id: int, bg: BackgroundTasks, db: Session = Depends(get_db), u: User = Depends(staff_only)):
    return _staff_action(queue.mark_absent)(ticket_id, bg, db, u)


@router.post("/tickets/{ticket_id}/recall", response_model=StaffTicketOut)
def recall(ticket_id: int, bg: BackgroundTasks, db: Session = Depends(get_db), u: User = Depends(staff_only)):
    return _staff_action(queue.recall)(ticket_id, bg, db, u)


@router.post("/tickets/{ticket_id}/transfer", response_model=StaffTicketOut)
def transfer(ticket_id: int, body: TransferIn, bg: BackgroundTasks, db: Session = Depends(get_db),
             u: User = Depends(staff_only)):
    return _staff_action(queue.transfer)(ticket_id, bg, db, u, body.service_id, body.counter_id)


@router.post("/tickets/{ticket_id}/priority", response_model=StaffTicketOut)
def set_priority(ticket_id: int, bg: BackgroundTasks, db: Session = Depends(get_db), u: User = Depends(staff_only)):
    """أولوية لذوي الهمم/الحالات الخاصة."""
    t = _staff_ticket(db, ticket_id, u)
    if t.status != TicketStatus.waiting:
        raise HTTPException(409, "الأولوية تُعطى أثناء الانتظار فقط")
    t.priority = True
    queue.log_event(db, t, "priority", u)
    db.commit()
    out = []
    queue.push_dept(out, t.service.department_id)
    dispatch(out, bg)
    return ticket_out(db, t, staff=True)
