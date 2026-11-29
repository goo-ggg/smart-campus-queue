"""المرحلة 6: الطلبات ورفع المستندات ومراجعتها وتتبع حالة الطلب."""
import os
from datetime import timezone
import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from ..ai import ocr
from ..ai.doc_quality import check
from ..audit import audit
from ..config import settings
from ..db import get_db
from ..deps import current_user, staff_only, student_only
from ..models import (STAFF_ROLES, DocStatus, Document, RequestStatus, RequiredDocument, Service, ServiceRequest,
                      User)
from ..ai.text import norm
from ..models import Counter, Ticket, TicketStatus
from ..schemas import DocReviewIn, DocumentOut, PaymentIn, RequestIn, RequestOut, RequestStatusIn
from ..timeutil import local_now
from ..services import queue
from ..services.notify import dispatch, notify_student
from .common import get_or_404, missing_docs, request_out

router = APIRouter(tags=["requests"])
R = RequestStatus

# مسار الحالات المسموح
TRANSITIONS = {
    R.submitted: {R.under_review, R.needs_changes, R.rejected},
    R.under_review: {R.needs_changes, R.ready, R.rejected},
    R.needs_changes: {R.under_review, R.rejected},
    R.ready: {R.delivered},
    R.delivered: set(),
    R.rejected: set(),
}
STATUS_AR = {R.submitted: "تم التقديم", R.under_review: "قيد المراجعة", R.needs_changes: "مطلوب تعديل",
             R.ready: "جاهز للاستلام", R.delivered: "تم الاستلام", R.rejected: "مرفوض"}
MAGIC = {b"%PDF": ("application/pdf", ".pdf"), b"\x89PNG": ("image/png", ".png"),
         b"\xff\xd8\xff": ("image/jpeg", ".jpg")}


def _sniff(data: bytes):
    """نتحقق من نوع الملف من محتواه الحقيقي، لا من اسمه."""
    for sig, info in MAGIC.items():
        if data.startswith(sig):
            return info
    return None


def _inspect(data: bytes, ctype: str, rd, r: ServiceRequest) -> dict:
    """فحص الجودة (AI-4) + قراءة المستند OCR (AI-6)."""
    q = check(data, ctype)
    if settings.enable_ocr:
        try:
            q["ocr"] = ocr.analyze(data, ctype, ocr.expected_kind(rd.name if rd else None),
                                   r.student.nid_hash, r.service.fee)
        except Exception as e:  # OCR لا يجب أن يمنع الرفع أبدًا
            q["ocr"] = {"available": True, "error": type(e).__name__, "issues": ["تعذّرت القراءة الآلية — يراجعه الموظف"]}
    return q


def _access(db, req_id: int, u: User) -> ServiceRequest:
    r = get_or_404(db, ServiceRequest, req_id, "الطلب غير موجود")
    if u.role in STAFF_ROLES:
        if not queue.can_use_department(u, r.service.department_id):
            raise HTTPException(403, "الطلب يتبع قسمًا آخر")
    elif r.student_id != u.student_id:
        raise HTTPException(404, "الطلب غير موجود")
    return r


@router.post("/requests", response_model=RequestOut, status_code=201)
def create(body: RequestIn, db: Session = Depends(get_db), u: User = Depends(student_only)):
    s = get_or_404(db, Service, body.service_id, "الخدمة غير موجودة")
    if not s.is_active:
        raise HTTPException(409, "الخدمة غير متاحة")
    queue.require_eligible(u.student, s)
    r = ServiceRequest(student_id=u.student_id, service_id=s.id, note=body.note.strip(),
                       payment_status="unpaid" if s.fee else "not_required")
    db.add(r)
    db.commit()
    return request_out(db, r)


@router.get("/requests/mine", response_model=list[RequestOut])
def mine(db: Session = Depends(get_db), u: User = Depends(student_only)):
    rs = db.query(ServiceRequest).filter_by(student_id=u.student_id).order_by(ServiceRequest.id.desc()).all()
    return [request_out(db, r) for r in rs]


@router.get("/requests/{req_id:int}", response_model=RequestOut)
def get_one(req_id: int, db: Session = Depends(get_db), u: User = Depends(current_user)):
    r = _access(db, req_id, u)
    return request_out(db, r, staff=u.role in STAFF_ROLES)


@router.post("/requests/{req_id}/documents", response_model=DocumentOut, status_code=201)
def upload(req_id: int, file: UploadFile = File(...), required_document_id: int | None = Form(None),
           db: Session = Depends(get_db), u: User = Depends(student_only)):
    r = _access(db, req_id, u)
    if r.status not in (R.submitted, R.needs_changes):
        raise HTTPException(409, "لا يمكن رفع مستندات في هذه المرحلة")
    rd = None
    if required_document_id is not None:
        rd = db.get(RequiredDocument, required_document_id)
        if not rd or rd.service_id != r.service_id:
            raise HTTPException(422, "المستند المطلوب لا يخص هذه الخدمة")
    limit = settings.max_upload_mb * 1024 * 1024
    data = file.file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(413, f"الحد الأقصى {settings.max_upload_mb}MB")
    kind = _sniff(data)
    if not kind:
        raise HTTPException(415, "الأنواع المسموحة: PDF أو PNG أو JPG")
    ctype, ext = kind
    os.makedirs(settings.upload_dir, exist_ok=True)
    stored = f"{uuid.uuid4().hex}{ext}"
    with open(os.path.join(settings.upload_dir, stored), "wb") as f:
        f.write(data)
    d = Document(request_id=r.id, required_document_id=required_document_id,
                 original_name=os.path.basename(file.filename or "file")[:200], stored_name=stored,
                 content_type=ctype, size=len(data), quality=_inspect(data, ctype, rd, r))
    db.add(d)
    if r.status == R.needs_changes:
        r.status = R.submitted
    db.commit()
    return d


@router.post("/documents/{doc_id}/ocr", response_model=DocumentOut)
def rerun_ocr(doc_id: int, db: Session = Depends(get_db), u: User = Depends(staff_only)):
    """إعادة القراءة الآلية لمستند (مثلًا بعد تحديث الموديل)."""
    d = get_or_404(db, Document, doc_id, "المستند غير موجود")
    r = _access(db, d.request_id, u)
    data = open(os.path.join(settings.upload_dir, d.stored_name), "rb").read()
    rd = db.get(RequiredDocument, d.required_document_id) if d.required_document_id else None
    d.quality = _inspect(data, d.content_type, rd, r)
    db.commit()
    return d


@router.get("/documents/{doc_id}/file")
def download(doc_id: int, db: Session = Depends(get_db), u: User = Depends(current_user)):
    d = get_or_404(db, Document, doc_id, "المستند غير موجود")
    _access(db, d.request_id, u)
    path = os.path.join(settings.upload_dir, d.stored_name)
    if not os.path.exists(path):
        raise HTTPException(404, "الملف غير موجود")
    return FileResponse(path, media_type=d.content_type, filename=d.original_name)


# ------------------------------------------------------------ الموظف
def _staff_scope(db, u: User, department_id: int | None):
    q = db.query(ServiceRequest).join(Service, ServiceRequest.service_id == Service.id)
    dept = department_id if u.role.value in ("supervisor", "admin") else u.department_id
    return q.filter(Service.department_id == dept) if dept else q


@router.get("/requests/summary")
def summary(department_id: int | None = None, db: Session = Depends(get_db), u: User = Depends(staff_only)):
    """بطاقات «فحص وتدقيق الطلبات»: الوارد اليوم، المكتملة، قيد المراجعة، بانتظار استيفاء."""
    start = local_now().replace(hour=0, minute=0, second=0, microsecond=0)
    start_utc = start.astimezone(timezone.utc).replace(tzinfo=None)
    rs = _staff_scope(db, u, department_id).all()
    today = [r for r in rs if r.created_at >= start_utc]
    return {"today_incoming": len(today),
            "complete": sum(1 for r in rs if r.status in (R.ready, R.delivered)),
            "under_review": sum(1 for r in rs if r.status in (R.submitted, R.under_review) and not missing_docs(r)),
            "needs_completion": sum(1 for r in rs if r.status == R.needs_changes
                                    or (r.status in (R.submitted, R.under_review) and missing_docs(r)))}


@router.get("/requests/upcoming")
def upcoming(counter_id: int, n: int = Query(3, ge=1, le=10), db: Session = Depends(get_db),
             u: User = Depends(staff_only)):
    """«التدقيق الاستباقي الذكي»: يفحص أوراق أول N تذاكر قبل وصولهم للشباك."""
    c = get_or_404(db, Counter, counter_id, "الشباك غير موجود")
    if not queue.can_use_department(u, c.department_id):
        raise HTTPException(403, "هذا الشباك يتبع قسمًا آخر")
    out = []
    for i, t in enumerate(queue.callable_for(db, c)[:n]):
        r = t.request
        issues = []
        if not r:
            issues.append("لا توجد مستندات مرفوعة مسبقًا")
        else:
            issues += [f"ناقص: {m}" for m in missing_docs(r)]
            # ملاحظات الفحص الآلي للمستندات التي لم يراجعها الموظف بعد فقط (قرار الموظف هو الأعلى)
            issues += [f"{d.original_name}: {x}" for d in r.documents if d.status == DocStatus.pending
                       for x in (d.quality or {}).get("issues", []) + ((d.quality or {}).get("ocr") or {}).get("issues", [])]
            if r.payment_status == "unpaid":
                issues.append("الرسوم غير مسددة")
        est = queue.estimate(db, t.service, i, single_counter=bool(t.preferred_counter_id))
        out.append({"ticket": t.number, "ticket_id": t.id, "position": i, "student_name": t.student.full_name,
                    "request_id": r.id if r else None, "expected_arrival_minutes": est["minutes"],
                    "ready": not issues, "issues": issues})
    return out


@router.get("/requests", response_model=list[RequestOut])
def list_requests(status: str | None = None, department_id: int | None = None, q: str | None = None,
                  limit: int = Query(50, le=200), offset: int = 0,
                  db: Session = Depends(get_db), u: User = Depends(staff_only)):
    query = _staff_scope(db, u, department_id)
    if status == "missing":
        rs = [r for r in query.order_by(ServiceRequest.id.desc()) if r.status == R.needs_changes or missing_docs(r)]
    else:
        if status:
            try:
                query = query.filter(ServiceRequest.status == R(status))
            except ValueError:
                raise HTTPException(422, "حالة غير صالحة")
        rs = query.order_by(ServiceRequest.id.desc()).all()
    if q:  # بحث بالاسم أو الكود أو رقم التذكرة
        qn = norm(q)
        nums = {t.request_id for t in db.query(Ticket).filter(Ticket.request_id.isnot(None)) if qn in norm(t.number)}
        rs = [r for r in rs if qn in norm(f"{r.student.full_name} {r.student.code} {r.service.name}") or r.id in nums]
    return [request_out(db, r, staff=True) for r in rs[offset:offset + limit]]


@router.patch("/requests/{req_id}/payment", response_model=RequestOut)
def set_payment(req_id: int, body: PaymentIn, db: Session = Depends(get_db), u: User = Depends(staff_only)):
    """تأكيد السداد (إلكتروني برقم مرجعي أو نقدي عند الشباك). لا توجد بوابة دفع مدفوعة."""
    r = _access(db, req_id, u)
    r.payment_status, r.payment_ref = body.status, (body.ref or "").strip() or None
    audit(db, u, f"payment_{body.status}", "request", r.id, r.payment_ref)
    db.commit()
    return request_out(db, r, staff=True)


@router.post("/requests/{req_id}/approve-documents", response_model=RequestOut)
def approve_all(req_id: int, bg: BackgroundTasks, db: Session = Depends(get_db), u: User = Depends(staff_only)):
    """«اعتماد المستندات وتجهيز المعاملة»."""
    r = _access(db, req_id, u)
    if r.status not in (R.submitted, R.under_review):
        raise HTTPException(409, "الطلب ليس في مرحلة المراجعة")
    if missing_docs(r):
        raise HTTPException(409, "توجد مستندات إلزامية ناقصة")
    for d in r.documents:
        if d.status == DocStatus.pending:
            d.status = DocStatus.accepted
    r.status = R.ready
    out = []
    notify_student(db, out, r.student, "تحديث حالة طلبك", f"طلب «{r.service.name}»: {STATUS_AR[R.ready]}.", "request")
    audit(db, u, "request_ready", "request", r.id)
    db.commit()
    dispatch(out, bg)
    return request_out(db, r, staff=True)


@router.patch("/requests/{req_id:int}", response_model=RequestOut)
def set_status(req_id: int, body: RequestStatusIn, bg: BackgroundTasks, db: Session = Depends(get_db),
               u: User = Depends(staff_only)):
    r = _access(db, req_id, u)
    try:
        new = R(body.status)
    except ValueError:
        raise HTTPException(422, "حالة غير صالحة")
    if new not in TRANSITIONS[r.status]:
        raise HTTPException(409, f"لا يمكن الانتقال من «{STATUS_AR[r.status]}» إلى «{STATUS_AR[new]}»")
    if new == R.ready and missing_docs(r):
        raise HTTPException(409, "توجد مستندات إلزامية ناقصة")
    r.status, r.staff_note = new, body.staff_note.strip()
    out = []
    msg = f"طلب «{r.service.name}»: {STATUS_AR[new]}." + (f" ملاحظة: {r.staff_note}" if r.staff_note else "")
    notify_student(db, out, r.student, "تحديث حالة طلبك", msg, "request")
    audit(db, u, f"request_{new.value}", "request", r.id)
    db.commit()
    dispatch(out, bg)
    return request_out(db, r, staff=True)


@router.patch("/documents/{doc_id}", response_model=DocumentOut)
def review_document(doc_id: int, body: DocReviewIn, bg: BackgroundTasks, db: Session = Depends(get_db),
                    u: User = Depends(staff_only)):
    d = get_or_404(db, Document, doc_id, "المستند غير موجود")
    r = _access(db, d.request_id, u)
    if body.status not in ("accepted", "rejected"):
        raise HTTPException(422, "الحالة: accepted أو rejected")
    if body.status == "rejected" and not (body.reason or "").strip():
        raise HTTPException(422, "اكتب سبب الرفض")
    d.status, d.reason = DocStatus(body.status), (body.reason or "").strip() or None
    out = []
    if d.status == DocStatus.rejected:
        r.status = R.needs_changes
        notify_student(db, out, r.student, "مستند مرفوض",
                       f"المستند «{d.original_name}» مرفوض: {d.reason}. ارفع نسخة جديدة.", "document")
    audit(db, u, f"document_{body.status}", "document", d.id)
    db.commit()
    dispatch(out, bg)
    return d
