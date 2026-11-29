from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from .config import settings


def utcnow() -> datetime:
    """UTC بدون tzinfo — كل الأوقات في القاعدة بهذا الشكل."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def local_now() -> datetime:
    return datetime.now(ZoneInfo(settings.timezone))


def to_local(dt: datetime | None) -> datetime | None:
    return dt.replace(tzinfo=timezone.utc).astimezone(ZoneInfo(settings.timezone)) if dt else None


def minutes(a: datetime | None, b: datetime | None) -> float | None:
    return (b - a).total_seconds() / 60 if a and b else None
