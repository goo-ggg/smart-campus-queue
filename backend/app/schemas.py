import re
from datetime import date, datetime, time

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


def _nid(v: str) -> str:
    v = v.strip()
    if not re.fullmatch(r"\d{14}", v):
        raise ValueError("الرقم القومي يجب أن يكون 14 رقمًا")
    return v


def _pw(v: str) -> str:
    if len(v) < 8 or not re.search(r"\d", v) or not re.search(r"[A-Za-z؀-ۿ]", v):
        raise ValueError("كلمة المرور 8 أحرف على الأقل وتحتوي على حرف ورقم")
    return v


def _email(v: str | None) -> str | None:
    if v is None or v == "":
        return None
    v = v.strip().lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", v):
        raise ValueError("بريد إلكتروني غير صالح")
    return v


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ------------------------------------------------------------ auth
def _phone(v: str | None) -> str | None:
    if not v:
        return None
    v = re.sub(r"[\s-]", "", v)
    if not re.fullmatch(r"(\+?20)?0?1[0125]\d{8}|0\d{8,9}", v):
        raise ValueError("رقم هاتف غير صالح")
    return v


class _Passwords(BaseModel):
    password: str
    confirm_password: str | None = None
    accept_terms: bool = False
    _p = field_validator("password")(_pw)

    @model_validator(mode="after")
    def _check(self):
        if self.confirm_password is not None and self.confirm_password != self.password:
            raise ValueError("تأكيد كلمة المرور غير مطابق")
        if not self.accept_terms:
            raise ValueError("يجب الموافقة على شروط الاستخدام وسياسة البيانات")
        return self


class StudentRegister(_Passwords):
    code: str
    national_id: str
    email: str | None = None
    full_name: str | None = None
    academic_year: int | None = None
    division: str | None = Field(None, max_length=160)
    _n = field_validator("national_id")(_nid)
    _e = field_validator("email")(_email)


class StaffRegister(_Passwords):
    """تسجيل موظف من الشاشة: يُفعَّل فورًا إن كان في الكشف، وإلا يُرسل للأدمن للاعتماد."""
    full_name: str = Field(min_length=5, max_length=200)
    national_id: str
    job_code: str = Field(min_length=1, max_length=30)
    email: str | None = None
    department_id: int | None = None
    job_title: str | None = Field(None, max_length=120)
    _n = field_validator("national_id")(_nid)
    _e = field_validator("email")(_email)


class StaffActivate(BaseModel):
    national_id: str
    password: str
    email: str | None = None
    _n = field_validator("national_id")(_nid)
    _p = field_validator("password")(_pw)
    _e = field_validator("email")(_email)


class LoginIn(BaseModel):
    """الدخول بالرقم القومي أو البريد الإلكتروني."""
    identifier: str | None = None
    national_id: str | None = None  # توافق مع الإصدار السابق
    password: str
    remember: bool = False

    @model_validator(mode="after")
    def _one(self):
        ident = (self.identifier or self.national_id or "").strip()
        if not ident:
            raise ValueError("اكتب الرقم القومي أو البريد الإلكتروني")
        if "@" not in ident:
            _nid(ident)
        self.identifier = ident.lower()
        return self


class RefreshIn(BaseModel):
    refresh_token: str


class ForgotIn(BaseModel):
    national_id: str
    _n = field_validator("national_id")(_nid)


class ResetIn(BaseModel):
    token: str
    new_password: str
    _p = field_validator("new_password")(_pw)


class ChangePasswordIn(BaseModel):
    old_password: str
    new_password: str
    _p = field_validator("new_password")(_pw)


class MeUpdate(BaseModel):
    email: str | None = None
    _e = field_validator("email")(_email)


PREF_KEYS = {"near_turn", "email", "sound_on_call", "transfer_alert", "peak_alert", "daily_report_email"}


class ProfileUpdate(BaseModel):
    email: str | None = None
    phone: str | None = None
    division: str | None = Field(None, max_length=160)
    prefs: dict[str, bool] | None = None
    _e = field_validator("email")(_email)
    _ph = field_validator("phone")(_phone)

    @field_validator("prefs")
    @classmethod
    def _prefs(cls, v):
        if v and set(v) - PREF_KEYS:
            raise ValueError(f"تفضيلات غير معروفة: {', '.join(set(v) - PREF_KEYS)}")
        return v


class TokenOut(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class MeOut(BaseModel):
    id: int
    role: str
    full_name: str
    email: str | None = None
    code: str | None = None
    academic_year: int | None = None
    department_id: int | None = None
    department: str | None = None


# ------------------------------------------------------------ catalog
class RequiredDocIn(BaseModel):
    name: str
    is_mandatory: bool = True


class RequiredDocOut(ORM):
    id: int
    name: str
    is_mandatory: bool


class DepartmentIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    is_active: bool = True
    location: str = ""
    directions: list[str] = []
    checkin_code: str | None = None


class DepartmentOut(ORM):
    id: int
    name: str
    is_active: bool
    location: str
    directions: list[str] | None
    checkin_code: str | None


class ServiceIn(BaseModel):
    department_id: int
    name: str = Field(min_length=2, max_length=160)
    description: str = ""
    prefix: str = Field("A", pattern=r"^[A-Z]{1,3}$")
    avg_minutes: int = Field(5, ge=1, le=240)
    daily_limit: int | None = Field(None, ge=1)
    category: str = ""
    fee: float = Field(0, ge=0)
    payment_note: str = ""
    conditions: list[dict] = []
    is_active: bool = True
    required_documents: list[RequiredDocIn] = []

    @field_validator("conditions")
    @classmethod
    def _conds(cls, v):
        for c in v:
            if c.get("type") not in ("enrolled", "years", "manual") or not c.get("label"):
                raise ValueError("كل شرط يحتاج type (enrolled|years|manual) و label")
        return v


class ServiceOut(ORM):
    id: int
    department_id: int
    name: str
    description: str
    prefix: str
    avg_minutes: int
    daily_limit: int | None
    category: str
    fee: float
    payment_note: str
    conditions: list[dict] | None
    is_active: bool
    required_documents: list[RequiredDocOut]


class CounterIn(BaseModel):
    department_id: int
    name: str = Field(min_length=1, max_length=60)
    service_ids: list[int] = []


class CounterOut(BaseModel):
    id: int
    department_id: int
    name: str
    is_open: bool
    is_paused: bool = False
    daily_target: int = 40
    operator_name: str | None = None
    service_ids: list[int]
    current_ticket: str | None = None
    waiting: int = 0


class HourIn(BaseModel):
    weekday: int = Field(ge=0, le=6)
    opens: time
    closes: time


class HolidayIn(BaseModel):
    day: date
    reason: str = ""


class HolidayOut(ORM):
    id: int
    day: date
    reason: str


class StaffIn(BaseModel):
    full_name: str
    national_id: str
    job_code: str | None = None
    job_title: str | None = None
    department_id: int | None = None
    role: str = "staff"
    _n = field_validator("national_id")(_nid)


class StaffOut(ORM):
    id: int
    full_name: str
    nid_last4: str
    job_code: str | None
    department_id: int | None
    role: str
    is_activated: bool
    is_approved: bool = True
    job_title: str | None = None


# ------------------------------------------------------------ tickets
class BookIn(BaseModel):
    service_id: int
    counter_id: int | None = None       # اختيار شباك بعينه (أو التوجيه التلقائي)
    slot_date: date | None = None       # حجز موعد مسبق
    slot_time: str | None = Field(None, pattern=r"^\d{2}:\d{2}$")


class ArriveIn(BaseModel):
    code: str | None = None


class KioskBookIn(BaseModel):
    code: str
    national_id: str
    service_id: int
    _n = field_validator("national_id")(_nid)


class TicketOut(BaseModel):
    id: int
    ref: str
    number: str
    status: str
    service_id: int
    service_name: str
    department_id: int
    counter_name: str | None
    priority: bool
    qr_token: str | None = None
    position: int | None = None
    estimated_minutes: float | None = None
    estimated_range: list[int] | None = None
    scheduled_for: datetime | None = None
    valid_until: str | None = None
    arrived: bool = False
    created_at: datetime
    called_at: datetime | None
    serving_at: datetime | None = None
    finished_at: datetime | None
    can_rate: bool = False


class StaffTicketOut(TicketOut):
    student_name: str
    student_code: str
    academic_year: int
    enrollment_status: str = ""
    division: str | None = None
    call_count: int = 0
    grace_deadline: datetime | None = None
    request_id: int | None = None
    docs_count: int = 0
    docs_complete: bool | None = None
    payment_status: str | None = None
    transferred: bool = False


class ServeIn(BaseModel):
    qr_token: str | None = None


class FinishIn(BaseModel):
    note: str | None = Field(None, max_length=300)


class TransferIn(BaseModel):
    service_id: int | None = None
    counter_id: int | None = None

    @model_validator(mode="after")
    def _one(self):
        if not self.service_id and not self.counter_id:
            raise ValueError("حدد الخدمة أو الشباك")
        return self


class RatingIn(BaseModel):
    stars: int = Field(ge=1, le=5)
    comment: str = Field("", max_length=1000)


# ------------------------------------------------------------ requests
class RequestIn(BaseModel):
    service_id: int
    note: str = Field("", max_length=1000)


class DocumentOut(ORM):
    id: int
    required_document_id: int | None
    original_name: str
    content_type: str
    size: int
    status: str
    reason: str | None
    quality: dict | None
    uploaded_at: datetime


class RequestOut(BaseModel):
    id: int
    service_id: int
    service_name: str
    status: str
    note: str
    staff_note: str
    created_at: datetime
    updated_at: datetime
    documents: list[DocumentOut]
    missing_documents: list[str]
    fee: float = 0
    payment_status: str
    payment_ref: str | None = None
    ticket: dict | None = None
    student_name: str | None = None
    student_code: str | None = None
    academic_year: int | None = None


class RequestStatusIn(BaseModel):
    status: str
    staff_note: str = Field("", max_length=1000)


class DocReviewIn(BaseModel):
    status: str  # accepted | rejected
    reason: str | None = Field(None, max_length=300)


class NotificationOut(ORM):
    id: int
    kind: str
    title: str
    body: str
    is_read: bool
    created_at: datetime


class AssistantIn(BaseModel):
    question: str = Field(min_length=2, max_length=500)


class PaymentIn(BaseModel):
    status: str = Field(pattern=r"^(unpaid|paid_electronic|paid_cash|not_required)$")
    ref: str | None = Field(None, max_length=60)


class FeedbackIn(BaseModel):
    kind: str = Field(pattern=r"^(suggestion|complaint)$")
    department_id: int | None = None
    details: str = Field(min_length=5, max_length=2000)


class SupportIn(BaseModel):
    counter_id: int | None = None
    category: str = Field(min_length=2, max_length=60)
    priority: str = Field("normal", pattern=r"^(normal|medium|urgent)$")
    description: str = Field("", max_length=2000)
