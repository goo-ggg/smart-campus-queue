"""AI-6: قراءة المستندات المرفوعة (OCR) — مجاني ومحلي بالكامل.

الخطوات:
1) تجهيز الصورة: اكتشاف حدود الورقة/البطاقة وتصحيح المنظور، تعديل الميل، تصحيح الإضاءة، إزالة التشويش.
2) قراءة النص بـ Tesseract (موديلات tessdata_best للعربية والإنجليزية).
3) الأرقام العربية الهندية (٠-٩) — نقطة ضعف Tesseract — يقرأها مصنّف مخصص مدرّب على 17 خطًا عربيًا.
4) استخراج الحقول حسب نوع المستند: مطابقة الرقم القومي ببصمة الطالب، ورقم العملية والمبلغ من الإيصال.

خصوصية: الرقم القومي المقروء لا يُخزّن؛ نخزن فقط «مطابق / غير مطابق / غير مقروء».
القرار النهائي دائمًا للموظف؛ النتيجة مساعدة وليست رفضًا تلقائيًا."""
import io
import itertools
import os
import re
import shutil
import subprocess
import tempfile

import numpy as np

from .text import norm

AR_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")
NUMCH = set("0123456789٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹")
MODEL = os.path.join(os.path.dirname(__file__), "models", "digits.joblib")
SZ = 24
_clf = {}

DOC_KEYWORDS = {
    "national_id": ["بطاقه تحقيق الشخصيه", "تحقيق الشخصيه", "جمهوريه مصر العربيه", "الرقم القومي", "تحقيق", "الشخصيه"],
    "receipt": ["ايصال", "سداد", "رقم العمليه", "المبلغ", "فوري", "تم الدفع", "تم السداد"],
    "certificate": ["شهاده", "تشهد", "مقيد", "بيان نجاح", "بيان درجات"],
    "military": ["التجنيد", "جند", "التعبئه", "وزاره الدفاع"],
}


def available() -> bool:
    try:
        import cv2  # noqa: F401
        import pytesseract  # noqa: F401
    except ImportError:
        return False
    return shutil.which("tesseract") is not None


# ------------------------------------------------------------------ تجهيز الصورة
def _doc_quad(img):
    import cv2
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    th = cv2.threshold(cv2.GaussianBlur(g, (0, 0), 3), 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1]
    th = cv2.morphologyEx(th, cv2.MORPH_CLOSE, np.ones((25, 25), np.uint8))
    cs, _ = cv2.findContours(th, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not cs:
        return img
    c = max(cs, key=cv2.contourArea)
    H, W = g.shape
    if not (0.35 * H * W < cv2.contourArea(c) < 0.98 * H * W):
        return img
    a = cv2.approxPolyDP(cv2.convexHull(c), 0.02 * cv2.arcLength(c, True), True)
    p = (a.reshape(-1, 2) if len(a) == 4 else cv2.boxPoints(cv2.minAreaRect(c))).astype(np.float32)
    s, d = p.sum(1), np.diff(p, axis=1).ravel()
    tl, br, tr, bl = p[s.argmin()], p[s.argmax()], p[d.argmin()], p[d.argmax()]
    w = int(max(np.linalg.norm(tr - tl), np.linalg.norm(br - bl)))
    h = int(max(np.linalg.norm(bl - tl), np.linalg.norm(br - tr)))
    if w < 100 or h < 100:
        return img
    M = cv2.getPerspectiveTransform(np.float32([tl, tr, br, bl]), np.float32([[0, 0], [w, 0], [w, h], [0, h]]))
    return cv2.warpPerspective(img, M, (w, h))


def _deskew(g):
    import cv2
    small = cv2.resize(g, None, fx=600 / max(g.shape), fy=600 / max(g.shape), interpolation=cv2.INTER_AREA)
    bw = cv2.threshold(cv2.medianBlur(small, 3), 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)[1]
    bw = cv2.morphologyEx(bw, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    h, w = bw.shape
    best, best_a = -1.0, 0.0
    for a in np.arange(-12, 12.01, 0.5):  # الزاوية التي تجعل سطور النص أوضح (أعلى تباين لمجموع الصفوف)
        v = cv2.warpAffine(bw, cv2.getRotationMatrix2D((w / 2, h / 2), a, 1), (w, h)).sum(1).var()
        if v > best:
            best, best_a = v, a
    H, W = g.shape
    return cv2.warpAffine(g, cv2.getRotationMatrix2D((W / 2, H / 2), best_a, 1), (W, H),
                          flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def preprocess(img):
    import cv2
    img = _doc_quad(img)
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    s = 2000 / max(g.shape)
    if s > 1:
        g = cv2.resize(g, None, fx=s, fy=s, interpolation=cv2.INTER_CUBIC)
    g = _deskew(g)
    g = cv2.divide(g, cv2.medianBlur(g, 51), scale=255)  # تصحيح الإضاءة غير المتساوية
    g = cv2.fastNlMeansDenoising(g, None, 12, 7, 21)
    return cv2.createCLAHE(1.5, (8, 8)).apply(g)


# ------------------------------------------------------------------ قارئ الأرقام العربية الهندية
def digit_features(bw, rel_h, rel_w):
    import cv2
    ys, xs = np.where(bw > 0)
    if len(xs) == 0:
        return None
    c = bw[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    h, w = c.shape
    s = max(h, w)
    sq = np.zeros((s, s), np.uint8)
    sq[(s - h) // 2:(s - h) // 2 + h, (s - w) // 2:(s - w) // 2 + w] = c
    v = cv2.resize(sq, (SZ, SZ), interpolation=cv2.INTER_AREA).astype(np.float32).ravel() / 255
    return np.concatenate([v, [rel_h * 3, rel_w * 3, w / max(h, 1)]])


def _segment(line, thr=None):
    """يقسّم سطر أرقام لأرقام منفصلة (الأرقام الهندية غير متصلة مثل الحروف)، من اليسار لليمين."""
    import cv2
    g = cv2.resize(line, None, fx=90 / line.shape[0], fy=90 / line.shape[0], interpolation=cv2.INTER_CUBIC)
    bw = (cv2.threshold(g, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)[1] if thr is None
          else (g < thr).astype(np.uint8) * 255)
    n, _, st, _ = cv2.connectedComponentsWithStats(bw, 8)
    comps = [st[i] for i in range(1, n) if st[i][4] > 6]
    if not comps:
        return []
    H = np.median([c[3] for c in comps if c[3] > 0.4 * max(cc[3] for cc in comps)])
    keep = sorted((c for c in comps if 0.12 * H <= c[3] <= 1.8 * H and c[2] <= 1.6 * H), key=lambda c: c[0])
    merged = []
    for c in keep:
        if merged and c[0] < merged[-1][0] + merged[-1][2] - 0.5 * min(c[2], merged[-1][2]):
            m = merged[-1]
            x0, y0 = min(c[0], m[0]), min(c[1], m[1])
            merged[-1] = np.array([x0, y0, max(c[0] + c[2], m[0] + m[2]) - x0, max(c[1] + c[3], m[1] + m[3]) - y0, 0])
        else:
            merged.append(np.array(c))
    return [(bw[c[1]:c[1] + c[3], c[0]:c[0] + c[2]], c[3] / H, c[2] / H) for c in merged]


def _model():
    if "m" not in _clf:
        import joblib
        _clf["m"] = joblib.load(MODEL)
    return _clf["m"]


def read_digit_line(line):
    """3 قراءات بعتبات مختلفة + تصويت ← (الأرقام، أقل ثقة، مصفوفة الاحتمالات)."""
    import cv2
    clf = _model()
    otsu = cv2.threshold(line, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[0]
    runs = []
    for thr in (None, otsu - 25, otsu + 25):
        fs = [f for f in (digit_features(*p) for p in _segment(line, thr)) if f is not None]
        if fs:
            runs.append(clf.predict_proba(np.array(fs)))
    if not runs:
        return "", 0.0, None
    lens = [len(r) for r in runs]
    L = max(set(lens), key=lens.count)
    P = sum(r for r in runs if len(r) == L) / lens.count(L)
    return "".join(str(int(i)) for i in P.argmax(1)), float(P.max(1).min()), P


def _text_bands(g):
    import cv2
    bw = cv2.threshold(cv2.GaussianBlur(g, (3, 3), 0), 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)[1]
    bw = cv2.morphologyEx(bw, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    # نحذف الأشكال الكبيرة (حدود البطاقة، إطار الصورة، الخلفية) حتى لا تدمج السطور
    n, lab, st, _ = cv2.connectedComponentsWithStats(bw, 8)
    big = [i for i in range(1, n) if st[i][2] > 0.5 * bw.shape[1] or st[i][3] > 0.15 * bw.shape[0]]
    if big:
        bw[np.isin(lab, big)] = 0
    on = bw.sum(1) / 255 > max(3, 0.004 * bw.shape[1])
    out, y = [], 0
    while y < len(on):
        if on[y]:
            y0 = y
            while y < len(on) and on[y]:
                y += 1
            if 15 < y - y0 < bw.shape[0] * 0.2:
                cols = np.where(bw[y0:y].sum(0) > 0)[0]
                out.append((cols.min(), y0, cols.max(), y))
        y += 1
    return out


def valid_nid(d: str) -> bool:
    return (len(d) == 14 and d.isdigit() and d[0] in "23" and 1 <= int(d[3:5]) <= 12
            and 1 <= int(d[5:7]) <= 31)


def _nid_candidates(g, data):
    """سطور مرشحة للرقم القومي: سطور Tesseract الرقمية + كل سطور النص (لا نعتمد على قراءته للأرقام)."""
    boxes = []
    lines = {}
    for i, t in enumerate(data["text"]):
        if t.strip():
            lines.setdefault((data["block_num"][i], data["par_num"][i], data["line_num"][i]), []).append(i)
    for idx in lines.values():
        txt = "".join(data["text"][i] for i in idx).replace(" ", "")
        nd = sum(ch in NUMCH for ch in txt)
        if nd >= 6 and nd >= 0.6 * len(txt):
            x0 = min(data["left"][i] for i in idx)
            y0 = min(data["top"][i] for i in idx)
            x1 = max(data["left"][i] + data["width"][i] for i in idx)
            y1 = max(data["top"][i] + data["height"][i] for i in idx)
            boxes.append((x0, y0, x1, y1, True))
    boxes += [(*b, False) for b in _text_bands(g)]
    out = []
    for x0, y0, x1, y1, from_tess in boxes:
        # صناديق Tesseract قد تقص أطراف السطر فنوسّعها؛ سطور الحبر دقيقة فنضيف هامشًا صغيرًا فقط
        ph = int((y1 - y0) * (0.45 if from_tess else 0.4))
        pw = int((y1 - y0) * 1.2) if from_tess else 10
        s, conf, P = read_digit_line(g[max(0, y0 - ph):y1 + ph, max(0, x0 - pw):x1 + pw])
        if len(s) == 14 and valid_nid(s):
            out.append((s, conf, P))
    return sorted(out, key=lambda r: -r[1])


def verify_nid(text: str, g, data, is_owner, max_unsure: int = 6) -> dict:
    """هل الرقم القومي في المستند يخص هذا الطالب؟ المقارنة ببصمة الرقم فقط (hash)،
    مع تجربة البديل الثاني للأرقام غير المؤكدة. لا يُخزَّن الرقم المقروء.
    is_owner(رقم) → True لو الرقم يخص الطالب (الباك إند يقارنه ببصمة الطالب hash)."""
    t = text.translate(AR_DIGITS)
    direct = [re.sub(r"\s", "", m) for m in re.findall(r"(?<!\d)([23](?:\s?\d){13})(?!\d)", t)]
    if any(is_owner(d) for d in direct if valid_nid(d)):
        return {"status": "match"}
    cands = _nid_candidates(g, data)
    for s, _, P in cands:
        order = np.argsort(P.max(1))[:max_unsure]
        alts = [list(np.argsort(P[i])[::-1][:2]) for i in order]
        for combo in itertools.product(*alts):
            c = list(s)
            for i, v in zip(order, combo):
                c[i] = str(v)
            if is_owner("".join(c)):
                return {"status": "match"}
    found = [d for d in direct if valid_nid(d)] + [c[0] for c in cands]
    if found:
        return {"status": "mismatch", "read_last4": found[0][-4:]}
    return {"status": "unreadable"}


# ------------------------------------------------------------------ الإيصال ونوع المستند
def receipt_fields(text: str, fee: float | None) -> dict:
    t = norm(text.translate(AR_DIGITS))
    label = r"(?:رقم العمليه|رقم المرجع|رقم الايصال|رقم الحركه|reference|ref|transaction)"
    # في السطور العربية قد يخرج الرقم قبل العنوان أو بعده
    ref = re.search(label + r"\D{0,6}(\d{5,16})", t) or re.search(r"(\d{5,16})\s{0,3}" + label, t)
    amt = re.search(r"(?:المبلغ|القيمه|amount)?\D{0,4}(\d{1,6}(?:[.,]\d{1,2})?)\s*(?:جنيه|ج م|جم|egp|le)\b", t)
    if not amt:
        amt = re.search(r"(?:المبلغ|القيمه|amount)\D{0,6}(\d{1,6}(?:[.,]\d{1,2})?)", t)
    amount = float(amt.group(1).replace(",", ".")) if amt else None
    return {"reference": ref.group(1) if ref else None, "amount": amount,
            "amount_matches_fee": None if (amount is None or not fee) else abs(amount - fee) < 0.01}


def classify(text: str) -> str:
    t = norm(text)
    scores = {k: sum(kw in t for kw in kws) for k, kws in DOC_KEYWORDS.items()}
    best = max(scores, key=scores.get)
    return best if scores[best] else "other"


# ------------------------------------------------------------------ نقطة الدخول
def _pdf_text_or_image(data: bytes):
    """PDF رقمي: نقرأ طبقة النص مباشرة (دقة كاملة). PDF ممسوح: نحوّل الصفحة الأولى لصورة."""
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "f.pdf")
        open(p, "wb").write(data)
        if shutil.which("pdftotext"):
            txt = subprocess.run(["pdftotext", "-l", "2", p, "-"], capture_output=True, text=True, timeout=30).stdout
            if len(norm(txt)) > 30:
                return txt, None
        if shutil.which("pdftoppm"):
            subprocess.run(["pdftoppm", "-r", "200", "-f", "1", "-l", "1", "-png", p, os.path.join(d, "pg")],
                           capture_output=True, timeout=60)
            pngs = sorted(x for x in os.listdir(d) if x.startswith("pg"))
            if pngs:
                return None, open(os.path.join(d, pngs[0]), "rb").read()
    return None, None


def analyze(data: bytes, content_type: str, expected: str | None = None, is_owner=None,
            fee: float | None = None, tessdata_dir: str | None = None) -> dict:
    """يقرأ المستند ويرجع نتيجة مختصرة تُحفظ مع المستند وتظهر للموظف."""
    if not available():
        return {"available": False}
    import cv2
    import pytesseract
    tessdata_dir = tessdata_dir or os.environ.get("TESSDATA_DIR") or None
    cfg = "--oem 1 --psm 3" + (f" --tessdata-dir {tessdata_dir}" if tessdata_dir else "")
    text, g, data_d, conf = None, None, None, None
    if content_type == "application/pdf":
        text, img_bytes = _pdf_text_or_image(data)
        if text is not None:
            conf = 99.0
        elif img_bytes:
            data = img_bytes
        else:
            return {"available": True, "doc_type": "other", "issues": ["تعذّر قراءة ملف PDF"]}
    if text is None:
        img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
        if img is None:
            return {"available": True, "doc_type": "other", "issues": ["تعذّر فتح الصورة"]}
        g = preprocess(img)
        data_d = pytesseract.image_to_data(g, lang="ara+eng", config=cfg, output_type=pytesseract.Output.DICT)
        words = [(w, float(c)) for w, c in zip(data_d["text"], data_d["conf"]) if w.strip() and float(c) >= 0]
        text = pytesseract.image_to_string(g, lang="ara+eng", config=cfg)
        conf = round(sum(c for _, c in words) / len(words), 1) if words else 0.0
    doc_type = classify(text)
    res = {"available": True, "doc_type": doc_type, "expected": expected, "confidence": conf,
           "words": len(norm(text).split()), "text_preview": " ".join(text.split())[:400], "issues": []}
    if res["words"] < 5:
        res["issues"].append("لم يُقرأ نص كافٍ من المستند (صورة غير واضحة أو مستند غير صحيح)")
    if expected and doc_type not in (expected, "other") and res["words"] >= 5:
        res["issues"].append("نوع المستند لا يبدو مطابقًا للمطلوب")
    if is_owner and (expected in ("national_id", "military") or doc_type in ("national_id", "military")):
        if g is None:  # PDF نصي
            t = text.translate(AR_DIGITS)
            ds = [re.sub(r"\s", "", m) for m in re.findall(r"(?<!\d)([23](?:\s?\d){13})(?!\d)", t)]
            res["national_id"] = ({"status": "match"} if any(is_owner(d) for d in ds)
                                  else {"status": "mismatch" if ds else "unreadable"})
        else:
            res["national_id"] = verify_nid(text, g, data_d, is_owner)
        st = res["national_id"]["status"]
        if res["doc_type"] == "other" and st in ("match", "mismatch") and expected in (None, "national_id"):
            res["doc_type"] = "national_id"  # وُجد رقم قومي صالح من 14 خانة
            res["issues"] = [i for i in res["issues"] if "نوع المستند" not in i]
        if st == "mismatch":
            res["issues"].append("الرقم القومي في المستند لا يطابق بيانات الطالب")
        elif st == "unreadable":
            res["issues"].append("تعذّر قراءة الرقم القومي — يراجعه الموظف")
    if expected == "receipt" or doc_type == "receipt":
        res["receipt"] = receipt_fields(text, fee)
        if res["receipt"]["amount_matches_fee"] is False:
            res["issues"].append(f"المبلغ في الإيصال ({res['receipt']['amount']:g}) لا يساوي رسوم الخدمة ({fee:g})")
        if not res["receipt"]["reference"]:
            res["issues"].append("لم يُعثر على رقم العملية في الإيصال")
    return res


def expected_kind(required_doc_name: str | None) -> str | None:
    """نوع المستند المتوقع من اسمه في الكتالوج."""
    n = norm(required_doc_name or "")
    if "جند" in n or "تجنيد" in n:          # «بطاقة ٦ جند» قبل «بطاقة»
        return "military"
    if any(k in n for k in ("علاجيه", "تامين", "كارنيه")):   # بطاقات غير بطاقة الرقم القومي
        return None
    if any(k in n for k in ("بطاقه", "الرقم القومي", "قومي", "جواز")):
        return "national_id"
    if any(k in n for k in ("ايصال", "سداد")):
        return "receipt"
    if any(k in n for k in ("شهاده", "بيان", "اثبات القيد")):
        return "certificate"
    return None
