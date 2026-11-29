import enum
import hashlib
from datetime import date, datetime, time

from sqlalchemy import (JSON, Boolean, Column, Date, DateTime, Enum, Float, ForeignKey, Index, Integer,
                        String, Table, Text, Time, UniqueConstraint, text)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .config import settings
from .db import Base
from .timeutil import utcnow


def hash_nid(nid) -> str:
    """الرقم القومي لا يُخزَّن أبدًا كما هو."""
    return hashlib.sha256((settings.nid_pepper + str(nid).strip()).encode()).hexdigest()


class Role(str, enum.Enum):
    student = "student"
    staff = "staff"
    supervisor = "supervisor"
    admin = "admin"


STAFF_ROLES = (Role.staff, Role.supervisor, Role.admin)
MANAGER_ROLES = (Role.supervisor, Role.admin)


class TicketStatus(str, enum.Enum):
    waiting = "waiting"
    called = "called"
    serving = "serving"
    done = "done"
    no_show = "no_show"
    cancelled = "cancelled"


ACTIVE_TICKET = (TicketStatus.waiting, TicketStatus.called, TicketStatus.serving)


class RequestStatus(str, enum.Enum):
    submitted = "submitted"
    under_review = "under_review"
    needs_changes = "needs_changes"
    ready = "ready"
    delivered = "delivered"
    rejected = "rejected"


class DocStatus(str, enum.Enum):
    pending = "pending"
    accepted = "accepted"
    rejected = "rejected"


# ---------------------------------------------------------------- الأشخاص
class Student(Base):
    """كشف شؤون الطلاب (مصدر التحقق)."""
    __tablename__ = "students"
    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(20), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(200))
    enrollment_status: Mapped[str] = mapped_column(String(50), default="")
    academic_year: Mapped[int] = mapped_column(Integer)
    nid_hash: Mapped[str] = mapped_column(String(64), index=True)
    nid_last4: Mapped[str] = mapped_column(String(4))
    birth_date: Mapped[date | None] = mapped_column(Date)          # مستخرج من الرقم القومي
    governorate: Mapped[str | None] = mapped_column(String(40))    # مستخرج من الرقم القومي
    division: Mapped[str | None] = mapped_column(String(160))      # القسم/الشعبة
    advisor: Mapped[str | None] = mapped_column(String(160))       # المرشد الأكاديمي
    user: Mapped["User | None"] = relationship(back_populates="student", uselist=False)


class Department(Base):
    __tablename__ = "departments"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    location: Mapped[str] = mapped_column(String(200), default="")
    directions: Mapped[list | None] = mapped_column(JSON)          # خطوات الوصول
    checkin_code: Mapped[str | None] = mapped_column(String(40))   # كود QR معلّق في الصالة (اختياري)
    services: Mapped[list["Service"]] = relationship(back_populates="department")
    counters: Mapped[list["Counter"]] = relationship(back_populates="department")
    hours: Mapped[list["WorkingHour"]] = relationship(cascade="all, delete-orphan")


class Staff(Base):
    """كشف الموظفين (يرفعه الأدمن)."""
    __tablename__ = "staff"
    id: Mapped[int] = mapped_column(primary_key=True)
    full_name: Mapped[str] = mapped_column(String(200))
    nid_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    nid_last4: Mapped[str] = mapped_column(String(4))
    job_code: Mapped[str | None] = mapped_column(String(30))
    department_id: Mapped[int | None] = mapped_column(ForeignKey("departments.id"))
    role: Mapped[Role] = mapped_column(Enum(Role), default=Role.staff)
    job_title: Mapped[str | None] = mapped_column(String(120))
    is_activated: Mapped[bool] = mapped_column(Boolean, default=False)
    is_approved: Mapped[bool] = mapped_column(Boolean, default=True)  # False = تسجيل ذاتي ينتظر الأدمن
    department: Mapped[Department | None] = relationship()


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    nid_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    email: Mapped[str | None] = mapped_column(String(200), unique=True)
    password_hash: Mapped[str] = mapped_column(String(200))
    role: Mapped[Role] = mapped_column(Enum(Role), default=Role.student)
    student_id: Mapped[int | None] = mapped_column(ForeignKey("students.id"), unique=True)
    staff_id: Mapped[int | None] = mapped_column(ForeignKey("staff.id"), unique=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    token_version: Mapped[int] = mapped_column(Integer, default=0)  # زيادته تبطل كل الجلسات
    phone: Mapped[str | None] = mapped_column(String(20))
    prefs: Mapped[dict | None] = mapped_column(JSON)               # تفضيلات التنبيهات
    terms_accepted_at: Mapped[datetime | None] = mapped_column(DateTime)
    failed_attempts: Mapped[int] = mapped_column(Integer, default=0)
    locked_until: Mapped[datetime | None] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    student: Mapped[Student | None] = relationship(back_populates="user")
    staff_profile: Mapped[Staff | None] = relationship()

    @property
    def department_id(self) -> int | None:
        return self.staff_profile.department_id if self.staff_profile else None

    def pref(self, key: str, default: bool = True) -> bool:
        return bool((self.prefs or {}).get(key, default))

    @property
    def full_name(self) -> str:
        if self.student:
            return self.student.full_name
        return self.staff_profile.full_name if self.staff_profile else ""


class PasswordReset(Base):
    __tablename__ = "password_resets"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    used: Mapped[bool] = mapped_column(Boolean, default=False)


# ---------------------------------------------------------------- الكتالوج
counter_services = Table(
    "counter_services", Base.metadata,
    Column("counter_id", ForeignKey("counters.id", ondelete="CASCADE"), primary_key=True),
    Column("service_id", ForeignKey("services.id", ondelete="CASCADE"), primary_key=True),
)


class Service(Base):
    __tablename__ = "services"
    id: Mapped[int] = mapped_column(primary_key=True)
    department_id: Mapped[int] = mapped_column(ForeignKey("departments.id"))
    name: Mapped[str] = mapped_column(String(160))
    description: Mapped[str] = mapped_column(Text, default="")
    prefix: Mapped[str] = mapped_column(String(3), default="A")   # حرف التذكرة A-024
    avg_minutes: Mapped[int] = mapped_column(Integer, default=5)
    daily_limit: Mapped[int | None] = mapped_column(Integer)
    category: Mapped[str] = mapped_column(String(80), default="")     # تبويب داخل القسم
    fee: Mapped[float] = mapped_column(Float, default=0)              # الرسوم بالجنيه
    payment_note: Mapped[str] = mapped_column(String(160), default="")
    conditions: Mapped[list | None] = mapped_column(JSON)             # شروط القبول
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    department: Mapped[Department] = relationship(back_populates="services")
    required_documents: Mapped[list["RequiredDocument"]] = relationship(cascade="all, delete-orphan")


class RequiredDocument(Base):
    __tablename__ = "required_documents"
    id: Mapped[int] = mapped_column(primary_key=True)
    service_id: Mapped[int] = mapped_column(ForeignKey("services.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(String(160))
    is_mandatory: Mapped[bool] = mapped_column(Boolean, default=True)


class Counter(Base):
    __tablename__ = "counters"
    id: Mapped[int] = mapped_column(primary_key=True)
    department_id: Mapped[int] = mapped_column(ForeignKey("departments.id"))
    name: Mapped[str] = mapped_column(String(60))
    is_open: Mapped[bool] = mapped_column(Boolean, default=False)
    is_paused: Mapped[bool] = mapped_column(Boolean, default=False)   # إيقاف مؤقت
    daily_target: Mapped[int] = mapped_column(Integer, default=40)
    operator_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    department: Mapped[Department] = relationship(back_populates="counters")
    services: Mapped[list[Service]] = relationship(secondary=counter_services)
    operator: Mapped[User | None] = relationship()


class WorkingHour(Base):
    __tablename__ = "working_hours"
    id: Mapped[int] = mapped_column(primary_key=True)
    department_id: Mapped[int] = mapped_column(ForeignKey("departments.id", ondelete="CASCADE"))
    weekday: Mapped[int] = mapped_column(Integer)  # 0=الاثنين ... 6=الأحد
    opens: Mapped[time] = mapped_column(Time)
    closes: Mapped[time] = mapped_column(Time)


class Holiday(Base):
    __tablename__ = "holidays"
    id: Mapped[int] = mapped_column(primary_key=True)
    day: Mapped[date] = mapped_column(Date, unique=True)
    reason: Mapped[str] = mapped_column(String(160), default="")


# ---------------------------------------------------------------- الطابور
class DailySequence(Base):
    __tablename__ = "daily_sequences"
    __table_args__ = (UniqueConstraint("service_id", "day"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    service_id: Mapped[int] = mapped_column(ForeignKey("services.id"))
    day: Mapped[date] = mapped_column(Date)
    last: Mapped[int] = mapped_column(Integer, default=0)


_ACTIVE_SQL = text("status IN ('waiting','called','serving')")


class Ticket(Base):
    __tablename__ = "tickets"
    __table_args__ = (
        # لا قيد تفرّد على (الخدمة، اليوم، التسلسل): التحويل ينقل التذكرة لخدمة أخرى برقمها الأصلي
        Index("ix_ticket_queue", "day", "status", "service_id"),
        # تذكرة نشطة واحدة فقط لكل طالب — مضمونة على مستوى القاعدة
        Index("uq_student_active_ticket", "student_id", unique=True,
              postgresql_where=_ACTIVE_SQL, sqlite_where=_ACTIVE_SQL),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    number: Mapped[str] = mapped_column(String(10))
    seq: Mapped[int] = mapped_column(Integer)
    day: Mapped[date] = mapped_column(Date)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id"), index=True)
    service_id: Mapped[int] = mapped_column(ForeignKey("services.id"))
    counter_id: Mapped[int | None] = mapped_column(ForeignKey("counters.id"))
    preferred_counter_id: Mapped[int | None] = mapped_column(ForeignKey("counters.id"))  # اختيار الطالب
    scheduled_for: Mapped[datetime | None] = mapped_column(DateTime)  # موعد مسبق (UTC)
    call_count: Mapped[int] = mapped_column(Integer, default=0)
    arrived_at: Mapped[datetime | None] = mapped_column(DateTime)     # الطالب أكّد وصوله للصالة
    request_id: Mapped[int | None] = mapped_column(ForeignKey("service_requests.id"))
    status: Mapped[TicketStatus] = mapped_column(Enum(TicketStatus), default=TicketStatus.waiting)
    priority: Mapped[bool] = mapped_column(Boolean, default=False)
    source: Mapped[str] = mapped_column(String(10), default="app")  # app | kiosk
    qr_token: Mapped[str] = mapped_column(String(40), unique=True)
    queue_key: Mapped[datetime] = mapped_column(DateTime, default=utcnow)  # ترتيب الطابور
    requeue_count: Mapped[int] = mapped_column(Integer, default=0)
    near_notified: Mapped[bool] = mapped_column(Boolean, default=False)
    # لقطات وقت الحجز (بيانات تدريب موديل وقت الانتظار — بلا بيانات شخصية)
    ahead_at_booking: Mapped[int | None] = mapped_column(Integer)
    open_counters_at_booking: Mapped[int | None] = mapped_column(Integer)
    predicted_wait_min: Mapped[float | None] = mapped_column(Float)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    called_at: Mapped[datetime | None] = mapped_column(DateTime)
    serving_at: Mapped[datetime | None] = mapped_column(DateTime)
    checked_in_at: Mapped[datetime | None] = mapped_column(DateTime)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime)
    served_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    student: Mapped[Student] = relationship()
    service: Mapped[Service] = relationship()
    counter: Mapped[Counter | None] = relationship(foreign_keys=[counter_id])
    preferred_counter: Mapped[Counter | None] = relationship(foreign_keys=[preferred_counter_id])
    request: Mapped["ServiceRequest | None"] = relationship()

    @property
    def ref(self) -> str:
        return f"SCQ-{self.day.year}-{self.id:05d}"


class TicketEvent(Base):
    __tablename__ = "ticket_events"
    id: Mapped[int] = mapped_column(primary_key=True)
    ticket_id: Mapped[int] = mapped_column(ForeignKey("tickets.id", ondelete="CASCADE"), index=True)
    action: Mapped[str] = mapped_column(String(30))
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    note: Mapped[str | None] = mapped_column(String(300))
    at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


# ---------------------------------------------------------------- الطلبات والمستندات
class ServiceRequest(Base):
    __tablename__ = "service_requests"
    id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id"), index=True)
    service_id: Mapped[int] = mapped_column(ForeignKey("services.id"))
    status: Mapped[RequestStatus] = mapped_column(Enum(RequestStatus), default=RequestStatus.submitted)
    note: Mapped[str] = mapped_column(Text, default="")
    staff_note: Mapped[str] = mapped_column(Text, default="")
    payment_status: Mapped[str] = mapped_column(String(20), default="unpaid")  # unpaid|paid_electronic|paid_cash|not_required
    payment_ref: Mapped[str | None] = mapped_column(String(60))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)
    student: Mapped[Student] = relationship()
    service: Mapped[Service] = relationship()
    documents: Mapped[list["Document"]] = relationship(back_populates="request", cascade="all, delete-orphan")


class Document(Base):
    __tablename__ = "documents"
    id: Mapped[int] = mapped_column(primary_key=True)
    request_id: Mapped[int] = mapped_column(ForeignKey("service_requests.id", ondelete="CASCADE"))
    required_document_id: Mapped[int | None] = mapped_column(ForeignKey("required_documents.id"))
    original_name: Mapped[str] = mapped_column(String(200))
    stored_name: Mapped[str] = mapped_column(String(80), unique=True)
    content_type: Mapped[str] = mapped_column(String(50))
    size: Mapped[int] = mapped_column(Integer)
    status: Mapped[DocStatus] = mapped_column(Enum(DocStatus), default=DocStatus.pending)
    reason: Mapped[str | None] = mapped_column(String(300))
    quality: Mapped[dict | None] = mapped_column(JSON)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    request: Mapped[ServiceRequest] = relationship(back_populates="documents")


# ---------------------------------------------------------------- إشعارات وتقييم وتدقيق
class Notification(Base):
    __tablename__ = "notifications"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(30), default="info")
    title: Mapped[str] = mapped_column(String(160))
    body: Mapped[str] = mapped_column(String(500))
    is_read: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Rating(Base):
    __tablename__ = "ratings"
    id: Mapped[int] = mapped_column(primary_key=True)
    ticket_id: Mapped[int] = mapped_column(ForeignKey("tickets.id"), unique=True)
    stars: Mapped[int] = mapped_column(Integer)
    comment: Mapped[str] = mapped_column(String(1000), default="")
    sentiment: Mapped[str | None] = mapped_column(String(10))
    sentiment_score: Mapped[float | None] = mapped_column(Float)
    topics: Mapped[list | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id: Mapped[int] = mapped_column(primary_key=True)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    action: Mapped[str] = mapped_column(String(60))
    entity: Mapped[str] = mapped_column(String(40))
    entity_id: Mapped[str | None] = mapped_column(String(40))
    detail: Mapped[str | None] = mapped_column(String(500))
    ip: Mapped[str | None] = mapped_column(String(64))
    at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)


class Feedback(Base):
    """صندوق الشكاوى والمقترحات."""
    __tablename__ = "feedback"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    kind: Mapped[str] = mapped_column(String(20))  # suggestion | complaint
    department_id: Mapped[int | None] = mapped_column(ForeignKey("departments.id"))
    details: Mapped[str] = mapped_column(String(2000))
    sentiment: Mapped[str | None] = mapped_column(String(10))
    topics: Mapped[list | None] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(String(20), default="new")  # new | reviewed | closed
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class SupportTicket(Base):
    """بلاغ دعم فني من الموظف."""
    __tablename__ = "support_tickets"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    counter_id: Mapped[int | None] = mapped_column(ForeignKey("counters.id"))
    category: Mapped[str] = mapped_column(String(60))
    priority: Mapped[str] = mapped_column(String(10), default="normal")  # normal | medium | urgent
    description: Mapped[str] = mapped_column(String(2000), default="")
    status: Mapped[str] = mapped_column(String(20), default="open")    # open | in_progress | resolved
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
