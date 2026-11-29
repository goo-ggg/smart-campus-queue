import hashlib
import secrets
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from .config import settings


def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode(), hashed.encode())
    except ValueError:
        return False


REMEMBER_DAYS = 30  # «تذكر تسجيل دخولي»


def make_token(user, kind: str, remember: bool = False) -> str:
    delta = (timedelta(minutes=settings.access_minutes) if kind == "access"
             else timedelta(days=REMEMBER_DAYS if remember else settings.refresh_days))
    now = datetime.now(timezone.utc)
    payload = {"sub": str(user.id), "role": user.role.value, "type": kind,
               "ver": user.token_version, "rem": remember, "iat": now, "exp": now + delta}
    return jwt.encode(payload, settings.jwt_secret, algorithm="HS256")


def decode_token(token: str, kind: str) -> dict:
    data = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    if data.get("type") != kind:
        raise jwt.InvalidTokenError("wrong token type")
    return data


def new_reset_token() -> tuple[str, str]:
    raw = secrets.token_urlsafe(32)
    return raw, hashlib.sha256(raw.encode()).hexdigest()


def hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()
