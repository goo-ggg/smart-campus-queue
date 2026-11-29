from datetime import timedelta

from fastapi import HTTPException

from ..config import settings
from ..models import Counter, DocStatus, Rating, ServiceRequest, Ticket, TicketEvent, TicketStatus
from ..schemas import CounterOut, DocumentOut, RequestOut, StaffTicketOut, TicketOut
from ..services import queue


def get_or_404(db, model, id_, msg="غير موجود"):
    obj = db.get(model, id_)
    if not obj:
        raise HTTPException(404, msg)
    return obj


def missing_docs(r: ServiceRequest) -> list[str]:
    uploaded = {d.required_document_id for d in r.documents if d.status != DocStatus.rejected}
    return [rd.name for rd in r.service.required_documents if rd.is_mandatory and rd.id not in uploaded]


def ticket_out(db, t: Ticket, owner: bool = False, staff: bool = False):
    counter = t.counter or t.preferred_counter
    data = dict(id=t.id, ref=t.ref, number=t.number, status=t.status.value, service_id=t.service_id,
                service_name=t.service.name, department_id=t.service.department_id,
                counter_name=counter.name if counter else None, priority=t.priority,
                scheduled_for=t.scheduled_for, arrived=t.arrived_at is not None,
                valid_until=queue.closing_time(t.service.department, t.day).strftime("%H:%M"),
                created_at=t.created_at, called_at=t.called_at, serving_at=t.serving_at, finished_at=t.finished_at)
    if t.status == TicketStatus.waiting:
        pos = queue.position(db, t)
        est = queue.estimate(db, t.service, pos, single_counter=bool(t.preferred_counter_id))
        data.update(position=pos, estimated_minutes=est["minutes"], estimated_range=est["range"])
    if owner:
        data["qr_token"] = t.qr_token
        data["can_rate"] = (t.status == TicketStatus.done
                            and not db.query(Rating).filter_by(ticket_id=t.id).first())
    if not staff:
        return TicketOut(**data)
    st, req = t.student, t.request
    transferred = db.query(TicketEvent).filter_by(ticket_id=t.id, action="transferred").first() is not None
    return StaffTicketOut(
        **data, student_name=st.full_name, student_code=st.code, academic_year=st.academic_year,
        enrollment_status=st.enrollment_status, division=st.division, call_count=t.call_count,
        grace_deadline=(t.called_at + timedelta(minutes=settings.grace_minutes))
        if t.status == TicketStatus.called and t.called_at else None,
        request_id=req.id if req else None, docs_count=len(req.documents) if req else 0,
        docs_complete=(not missing_docs(req)) if req else None,
        payment_status=req.payment_status if req else ("not_required" if not t.service.fee else None),
        transferred=transferred)


def counter_out(db, c: Counter) -> CounterOut:
    cur = queue.current_of(db, c)
    return CounterOut(id=c.id, department_id=c.department_id, name=c.name, is_open=c.is_open,
                      is_paused=c.is_paused, daily_target=c.daily_target,
                      operator_name=c.operator.full_name if c.operator else None,
                      service_ids=[s.id for s in c.services],
                      current_ticket=cur.number if cur else None, waiting=len(queue.callable_for(db, c)))


def request_out(db, r: ServiceRequest, staff: bool = False) -> RequestOut:
    t = (db.query(Ticket).filter(Ticket.request_id == r.id).order_by(Ticket.id.desc()).first())
    ticket = None
    if t:
        ticket = {"id": t.id, "number": t.number, "status": t.status.value,
                  "position": queue.position(db, t) if t.status == TicketStatus.waiting else None}
    out = RequestOut(id=r.id, service_id=r.service_id, service_name=r.service.name, status=r.status.value,
                     note=r.note, staff_note=r.staff_note, created_at=r.created_at, updated_at=r.updated_at,
                     documents=[DocumentOut.model_validate(d) for d in r.documents], missing_documents=missing_docs(r),
                     fee=r.service.fee, payment_status=r.payment_status, payment_ref=r.payment_ref, ticket=ticket)
    if staff:
        out.student_name, out.student_code = r.student.full_name, r.student.code
        out.academic_year = r.student.academic_year
    return out
