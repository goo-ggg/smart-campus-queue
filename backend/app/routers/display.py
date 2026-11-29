"""المرحلة 5: شاشة العرض + WebSocket (أرقام فقط، بدون بيانات شخصية)."""
from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import user_from_token
from ..models import Department
from ..realtime import manager
from ..services import queue
from ..timeutil import utcnow
from .common import get_or_404

router = APIRouter(tags=["display"])


@router.get("/display/departments/{dept_id}")
def display(dept_id: int, db: Session = Depends(get_db)):
    d = get_or_404(db, Department, dept_id, "القسم غير موجود")
    counters = []
    for c in d.counters:
        cur = queue.current_of(db, c)
        counters.append({"name": c.name, "is_open": c.is_open, "current": cur.number if cur else None,
                         "status": cur.status.value if cur else None})
    nxt = queue.queue_for(db, [s.id for s in d.services])[:8]
    return {"department": d.name, "is_open_now": queue.department_open(db, d), "counters": counters,
            "next": [t.number for t in nxt], "updated_at": utcnow()}


async def _hold(room: str, ws: WebSocket):
    await manager.connect(room, ws)
    try:
        while True:
            await ws.receive_text()  # ping من العميل
    except WebSocketDisconnect:
        manager.disconnect(room, ws)


@router.websocket("/ws/departments/{dept_id}")
async def ws_department(ws: WebSocket, dept_id: int):
    await _hold(f"dept:{dept_id}", ws)


@router.websocket("/ws/me")
async def ws_me(ws: WebSocket, token: str = Query(...), db: Session = Depends(get_db)):
    try:
        uid = user_from_token(db, token).id
    except Exception:
        await ws.close(code=4401)
        return
    finally:
        db.close()  # لا نحجز اتصالًا بالقاعدة طوال مدة الـ WebSocket
    await _hold(f"user:{uid}", ws)
