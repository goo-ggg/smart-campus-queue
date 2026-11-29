"""AI-4: فحص مبدئي لجودة المستند المرفوع (مجاني، Pillow + numpy).
قراءة النص نفسه في ocr.py (AI-6). القرار النهائي دائمًا للموظف."""
import io

import numpy as np
from PIL import Image

MIN_SHORT, MIN_LONG = 400, 600
SHARPNESS_MIN = 60.0


def check_image(data: bytes) -> dict:
    try:
        im = Image.open(io.BytesIO(data))
        im.load()
    except Exception:
        return {"ok": False, "issues": ["الملف تالف أو ليس صورة"], "metrics": {}}
    issues = []
    w, h = im.size
    if min(w, h) < MIN_SHORT or max(w, h) < MIN_LONG:
        issues.append("دقة الصورة منخفضة")
    g = im.convert("L")
    g.thumbnail((1000, 1000))
    a = np.asarray(g, dtype=float)
    bright = float(a.mean())
    if bright < 50:
        issues.append("الصورة مظلمة")
    elif bright > 225:
        issues.append("الصورة شديدة الإضاءة")
    lap = (-4 * a[1:-1, 1:-1] + a[:-2, 1:-1] + a[2:, 1:-1] + a[1:-1, :-2] + a[1:-1, 2:])
    sharp = float(lap.var()) if lap.size else 0.0
    if sharp < SHARPNESS_MIN:
        issues.append("الصورة غير واضحة (مهزوزة)")
    res = {"ok": not issues, "issues": issues,
           "metrics": {"width": w, "height": h, "brightness": round(bright, 1), "sharpness": round(sharp, 1)}}
    return res


def check(data: bytes, content_type: str) -> dict:
    if content_type == "application/pdf":
        return {"ok": len(data) > 1024, "issues": [] if len(data) > 1024 else ["ملف PDF صغير بشكل غير طبيعي"],
                "metrics": {"bytes": len(data)}}
    return check_image(data)
