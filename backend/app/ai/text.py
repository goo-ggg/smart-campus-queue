import re

_TASHKEEL = re.compile(r"[ؐ-ًؚ-ٰٟـ]")


def norm(s: str) -> str:
    """توحيد الكتابة العربية: الهمزات، التاء المربوطة، الألف المقصورة، التشكيل."""
    s = _TASHKEEL.sub("", s or "")
    s = re.sub("[إأآٱا]", "ا", s).replace("ة", "ه").replace("ى", "ي").replace("ؤ", "و").replace("ئ", "ي")
    s = re.sub(r"[^\w\s]", " ", s.lower())
    return re.sub(r"\s+", " ", s).strip()
