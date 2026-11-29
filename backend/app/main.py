import asyncio
import logging
from contextlib import asynccontextmanager

import anyio
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.orm import Session

from . import models  # noqa: F401  (تسجيل الجداول)
from .config import settings
from .db import Base, SessionLocal, engine, get_db
from .errors import AppError
from .ratelimit import RateLimit
from .routers import admin, auth, catalog, counters, display, misc, portal, requests, tickets
from .services import queue, stats
from .timeutil import local_now
from .services.notify import dispatch_now

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("scq")


_last_report = {"day": None}


def _sweep_once() -> list:
    """ينهي مهلة الحضور، ويُنهي تذاكر الأيام السابقة، ويرسل تقرير اليوم بالبريد لمن فعّله."""
    out = []
    with SessionLocal() as db:
        for d in db.query(models.Department).filter_by(is_active=True):
            queue.expire_called(db, d.id, out)
        queue.expire_past_days(db)
        now = local_now()
        if now.hour >= settings.daily_report_hour and _last_report["day"] != now.date():
            _last_report["day"] = now.date()
            for c in db.query(models.Counter).filter(models.Counter.operator_id.isnot(None)):
                op = c.operator
                if op and op.email and op.pref("daily_report_email", False):
                    body = "\n".join(stats.today_text(stats.today_dashboard(db, c), f"ملخص الأداء اليومي — {c.name}"))
                    out.append(("email", op.email, "ملخص الأداء اليومي", body))
        db.commit()
    return out


async def _sweeper():
    while True:
        await asyncio.sleep(30)
        try:
            out = await anyio.to_thread.run_sync(_sweep_once)
            await dispatch_now(out)
        except Exception:
            log.exception("sweeper failed")


@asynccontextmanager
async def lifespan(app: FastAPI):
    if settings.auto_create_tables:
        Base.metadata.create_all(engine)
    task = asyncio.create_task(_sweeper()) if settings.enable_sweeper else None
    yield
    if task:
        task.cancel()


app = FastAPI(title="Smart Campus Queue API", version="1.0.0", lifespan=lifespan)
app.add_middleware(RateLimit)
app.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()],
                   allow_credentials=True, allow_methods=["*"], allow_headers=["*"])


@app.exception_handler(AppError)
async def app_error(_, exc: AppError):
    return JSONResponse({"detail": exc.message}, status_code=exc.status)


for r in (auth, admin, catalog, tickets, counters, display, requests, misc, portal):
    app.include_router(r.router)


@app.get("/health", tags=["health"])
def health(db: Session = Depends(get_db)):
    db.execute(text("select 1"))
    return {"status": "ok"}
