"""WebSocket بسيط داخل العملية الواحدة.
ملاحظة: مع أكثر من worker يلزم Redis pub/sub (موجود في docker-compose) — انظر الدليل."""
from collections import defaultdict

from fastapi import WebSocket


class Manager:
    def __init__(self):
        self.rooms: dict[str, set[WebSocket]] = defaultdict(set)

    async def connect(self, room: str, ws: WebSocket):
        await ws.accept()
        self.rooms[room].add(ws)

    def disconnect(self, room: str, ws: WebSocket):
        self.rooms[room].discard(ws)

    async def broadcast(self, room: str, data: dict):
        for ws in list(self.rooms.get(room, ())):
            try:
                await ws.send_json(data)
            except Exception:
                self.disconnect(room, ws)


manager = Manager()
