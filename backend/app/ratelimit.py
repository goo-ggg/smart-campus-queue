"""تحديد معدل الطلبات (نافذة دقيقة) للمسارات الحساسة. داخل العملية — مجاني ولا يحتاج خدمة خارجية."""
import time
from collections import defaultdict, deque

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

from .config import settings

PROTECTED = ("/auth/", "/kiosk/", "/ai/assistant")


class RateLimit(BaseHTTPMiddleware):
    def __init__(self, app):
        super().__init__(app)
        self.hits: dict[tuple, deque] = defaultdict(deque)

    async def dispatch(self, request, call_next):
        path = request.url.path
        if request.method != "GET" and path.startswith(PROTECTED):
            key = (request.client.host if request.client else "?", path)
            now, q = time.monotonic(), self.hits[key]
            while q and now - q[0] > 60:
                q.popleft()
            if len(q) >= settings.rate_limit_per_minute:
                return JSONResponse({"detail": "طلبات كثيرة، انتظر دقيقة"}, status_code=429)
            q.append(now)
        return await call_next(request)
