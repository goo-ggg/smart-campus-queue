"""الإشعارات: سجل داخل التطبيق + WebSocket + بريد (اختياري ومجاني عبر SMTP).
الدوال تضيف لـ outbox، والراوتر يرسلها بعد الـ commit."""
import logging
import smtplib
from email.message import EmailMessage

import anyio

from ..config import settings
from ..models import Notification
from ..realtime import manager

log = logging.getLogger("scq.notify")


def notify(db, out, user, title: str, body: str, kind: str = "info"):
    if not user:
        return  # طالب بدون حساب (حجز من الكشك)
    if kind == "near" and not user.pref("near_turn"):
        return  # الطالب أوقف تنبيه "دورك قرّب"
    db.add(Notification(user_id=user.id, title=title, body=body, kind=kind))
    if out is not None:
        out.append(("ws", f"user:{user.id}", {"type": "notification", "kind": kind, "title": title, "body": body}))
        if user.email and settings.smtp_host and user.pref("email"):
            out.append(("email", user.email, title, body))


def notify_student(db, out, student, title, body, kind="info"):
    notify(db, out, student.user if student else None, title, body, kind)


def push_dept(out, dept_id: int):
    if out is not None:
        out.append(("ws", f"dept:{dept_id}", {"type": "queue_update"}))


def send_email(to: str, subject: str, body: str):
    if not settings.smtp_host:
        return
    msg = EmailMessage()
    msg["From"] = settings.smtp_from or settings.smtp_user
    msg["To"], msg["Subject"] = to, subject
    msg.set_content(body)
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as s:
            s.starttls()
            if settings.smtp_user:
                s.login(settings.smtp_user, settings.smtp_password or "")
            s.send_message(msg)
    except Exception:  # البريد لا يجب أن يوقف النظام
        log.exception("email failed")


def dispatch(out, bg):
    """من داخل راوتر: بعد الـ commit."""
    for item in out:
        if item[0] == "ws":
            bg.add_task(manager.broadcast, item[1], item[2])
        else:
            bg.add_task(send_email, *item[1:])


async def dispatch_now(out):
    """من داخل مهمة خلفية async."""
    for item in out:
        if item[0] == "ws":
            await manager.broadcast(item[1], item[2])
        else:
            await anyio.to_thread.run_sync(send_email, *item[1:])
