from datetime import timedelta

import jwt
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from ..audit import audit
from ..config import settings
from ..db import get_db
from ..deps import client_ip, current_user
from ..models import PasswordReset, Role, Staff, Student, User, hash_nid
from ..schemas import (ChangePasswordIn, ForgotIn, LoginIn, MeOut, MeUpdate, RefreshIn, ResetIn, StaffActivate,
                       StaffRegister, StudentRegister, TokenOut)
from ..security import decode_token, hash_password, hash_token, make_token, new_reset_token, verify_password
from ..services.notify import send_email
from ..timeutil import utcnow

router = APIRouter(prefix="/auth", tags=["auth"])
MAX_ATTEMPTS, LOCK_MIN = 5, 15


def _tokens(u: User, remember: bool = False) -> TokenOut:
    return TokenOut(access_token=make_token(u, "access"), refresh_token=make_token(u, "refresh", remember))


def _email_free(db, email, me_id=None):
    if email:
        other = db.query(User).filter_by(email=email).first()
        if other and other.id != me_id:
            raise HTTPException(409, "البريد مستخدم")


@router.post("/student/register", response_model=TokenOut, status_code=201)
def student_register(body: StudentRegister, request: Request, db: Session = Depends(get_db)):
    nid = hash_nid(body.national_id)
    st = db.query(Student).filter_by(code=body.code.strip()).one_or_none()
    if not st or st.nid_hash != nid:  # رسالة واحدة حتى لا نكشف وجود الكود
        raise HTTPException(400, "البيانات غير مطابقة لكشف الكلية")
    if body.academic_year is not None and body.academic_year != st.academic_year:
        raise HTTPException(400, "الفرقة الدراسية لا تطابق كشف الكلية")
    if st.user or db.query(User).filter_by(nid_hash=nid).first():
        raise HTTPException(409, "يوجد حساب بالفعل لهذا الطالب")
    _email_free(db, body.email)
    if body.division:
        st.division = body.division.strip()
    u = User(nid_hash=nid, email=body.email, password_hash=hash_password(body.password),
             role=Role.student, student_id=st.id, terms_accepted_at=utcnow())
    db.add(u)
    db.flush()
    audit(db, u, "register", "user", u.id, ip=client_ip(request))
    db.commit()
    return _tokens(u)


@router.post("/staff/activate", response_model=TokenOut, status_code=201)
def staff_activate(body: StaffActivate, request: Request, db: Session = Depends(get_db)):
    nid = hash_nid(body.national_id)
    sf = db.query(Staff).filter_by(nid_hash=nid).one_or_none()
    if not sf:
        raise HTTPException(400, "الرقم القومي غير موجود في كشف الموظفين")
    if sf.is_activated or db.query(User).filter_by(nid_hash=nid).first():
        raise HTTPException(409, "الحساب مفعّل بالفعل")
    _email_free(db, body.email)
    u = User(nid_hash=nid, email=body.email, password_hash=hash_password(body.password),
             role=sf.role, staff_id=sf.id)
    sf.is_activated = True
    db.add(u)
    db.flush()
    audit(db, u, "activate", "user", u.id, ip=client_ip(request))
    db.commit()
    return _tokens(u)


@router.post("/staff/register", status_code=201)
def staff_register(body: StaffRegister, request: Request, db: Session = Depends(get_db)):
    """شاشة «إنشاء حساب موظف»: لو الرقم القومي في الكشف يُفعَّل فورًا، وإلا يُنشأ طلب ينتظر اعتماد الأدمن."""
    nid = hash_nid(body.national_id)
    if db.query(User).filter_by(nid_hash=nid).first():
        raise HTTPException(409, "يوجد حساب بهذا الرقم القومي")
    _email_free(db, body.email)
    sf = db.query(Staff).filter_by(nid_hash=nid).one_or_none()
    if sf and sf.job_code and sf.job_code != body.job_code.strip():
        raise HTTPException(400, "الكود الوظيفي لا يطابق كشف الموظفين")
    pending = sf is None
    if pending:
        sf = Staff(full_name=body.full_name.strip(), nid_hash=nid, nid_last4=body.national_id[-4:],
                   job_code=body.job_code.strip(), department_id=body.department_id, job_title=body.job_title,
                   role=Role.staff, is_approved=False)
        db.add(sf)
        db.flush()
    elif body.job_title:
        sf.job_title = body.job_title
    u = User(nid_hash=nid, email=body.email, password_hash=hash_password(body.password), role=sf.role,
             staff_id=sf.id, is_active=not pending, terms_accepted_at=utcnow())
    sf.is_activated = not pending
    db.add(u)
    db.flush()
    audit(db, u, "staff_register_pending" if pending else "activate", "user", u.id, ip=client_ip(request))
    db.commit()
    if pending:
        return {"status": "pending_approval", "detail": "تم إرسال طلبك، وسيُفعَّل الحساب بعد اعتماد الإدارة"}
    return {"status": "active", **_tokens(u).model_dump()}


@router.post("/login", response_model=TokenOut)
def login(body: LoginIn, request: Request, db: Session = Depends(get_db)):
    ident = body.identifier
    u = (db.query(User).filter_by(email=ident) if "@" in ident
         else db.query(User).filter_by(nid_hash=hash_nid(ident))).one_or_none()
    bad = HTTPException(status.HTTP_401_UNAUTHORIZED, "بيانات الدخول غير صحيحة")
    if not u:
        raise bad
    if not u.is_active:
        if u.staff_profile and not u.staff_profile.is_approved and verify_password(body.password, u.password_hash):
            raise HTTPException(403, "حسابك في انتظار اعتماد الإدارة")
        raise bad
    if u.locked_until and u.locked_until > utcnow():
        raise HTTPException(429, "تم قفل الحساب مؤقتًا بسبب محاولات خاطئة، حاول بعد 15 دقيقة")
    if not verify_password(body.password, u.password_hash):
        u.failed_attempts += 1
        if u.failed_attempts >= MAX_ATTEMPTS:
            u.locked_until, u.failed_attempts = utcnow() + timedelta(minutes=LOCK_MIN), 0
            audit(db, u, "locked", "user", u.id, ip=client_ip(request))
        db.commit()
        raise bad
    u.failed_attempts, u.locked_until = 0, None
    audit(db, u, "login", "user", u.id, ip=client_ip(request))
    db.commit()
    return _tokens(u, body.remember)


@router.post("/refresh", response_model=TokenOut)
def refresh(body: RefreshIn, db: Session = Depends(get_db)):
    try:
        data = decode_token(body.refresh_token, "refresh")
    except jwt.PyJWTError:
        raise HTTPException(401, "رمز التجديد غير صالح")
    u = db.get(User, int(data["sub"]))
    if not u or not u.is_active or data.get("ver") != u.token_version:
        raise HTTPException(401, "رمز التجديد غير صالح")
    return _tokens(u, bool(data.get("rem")))


@router.post("/logout", status_code=204)
def logout(u: User = Depends(current_user), db: Session = Depends(get_db)):
    """يبطل كل جلسات المستخدم (access + refresh)."""
    u.token_version += 1
    db.commit()


@router.get("/me", response_model=MeOut)
def me(u: User = Depends(current_user)):
    out = MeOut(id=u.id, role=u.role.value, full_name=u.full_name, email=u.email)
    if u.student:
        out.code, out.academic_year = u.student.code, u.student.academic_year
    elif u.staff_profile and u.staff_profile.department:
        out.department_id, out.department = u.staff_profile.department_id, u.staff_profile.department.name
    return out


@router.patch("/me", response_model=MeOut)
def update_me(body: MeUpdate, u: User = Depends(current_user), db: Session = Depends(get_db)):
    _email_free(db, body.email, u.id)
    u.email = body.email
    db.commit()
    return me(u)


@router.post("/password/change", status_code=204)
def change_password(body: ChangePasswordIn, u: User = Depends(current_user), db: Session = Depends(get_db)):
    if not verify_password(body.old_password, u.password_hash):
        raise HTTPException(400, "كلمة المرور الحالية غير صحيحة")
    u.password_hash = hash_password(body.new_password)
    u.token_version += 1
    db.commit()


@router.post("/password/forgot", status_code=202)
def forgot(body: ForgotIn, bg: BackgroundTasks, db: Session = Depends(get_db)):
    """يرجع نفس الرد دائمًا (لا يكشف وجود الحساب). الرابط يُرسل على البريد المسجّل."""
    u = db.query(User).filter_by(nid_hash=hash_nid(body.national_id)).one_or_none()
    if u and u.is_active and u.email:
        raw, h = new_reset_token()
        db.add(PasswordReset(user_id=u.id, token_hash=h, expires_at=utcnow() + timedelta(minutes=30)))
        db.commit()
        link = f"{settings.frontend_url}/reset-password?token={raw}"
        bg.add_task(send_email, u.email, "استعادة كلمة المرور",
                    f"لإعادة تعيين كلمة المرور افتح الرابط (صالح 30 دقيقة):\n{link}")
    return {"detail": "لو الحساب موجود وله بريد مسجّل، سيصلك رابط الاستعادة"}


@router.post("/password/reset", status_code=204)
def reset(body: ResetIn, db: Session = Depends(get_db)):
    pr = db.query(PasswordReset).filter_by(token_hash=hash_token(body.token)).one_or_none()
    if not pr or pr.used or pr.expires_at < utcnow():
        raise HTTPException(400, "الرابط غير صالح أو منتهي")
    u = db.get(User, pr.user_id)
    u.password_hash = hash_password(body.new_password)
    u.token_version += 1
    u.failed_attempts, u.locked_until = 0, None
    pr.used = True
    db.commit()
