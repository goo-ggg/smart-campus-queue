"""AI-5: تحليل مشاعر تعليقات التقييم (عربي/مصري) + المواضيع المتكررة. معجم محلي مجاني."""
from .text import norm

POS = ["ممتاز", "جميل", "شكرا", "سريع", "محترم", "كويس", "رائع", "منظم", "سهل", "مريح", "تمام",
       "احسن", "حلو", "متعاون", "فاهم", "عظيم", "جامد", "مفيد", "بسرعه", "واضح", "لطيف"]
NEG = ["وحش", "بطيء", "بطئ", "بطيئ", "زحمه", "سيء", "سيئ", "متاخر", "اتاخر", "تاخير", "استنيت", "زفت",
       "صعب", "معقد", "عطل", "مشكله", "غلط", "مقرف", "زهقت", "طويل", "اهمال", "قليل الذوق", "مبيردش",
       "فوضي", "ملخبط", "رخم"]
NEGATORS = {"مش", "مو", "ليس", "غير", "ما", "مفيش", "لا", "مكانش", "بدون"}
TOPICS = {
    "الانتظار": ["انتظار", "استني", "مستني", "زحم", "طابور", "اتاخر", "تاخير", "وقت", "طويل"],
    "الموظف": ["موظف", "معامله", "محترم", "اسلوب", "متعاون", "رخم", "ذوق"],
    "التطبيق": ["تطبيق", "موقع", "نظام", "اشعار", "qr", "برنامج", "ابلكيشن"],
    "المستندات": ["ورق", "مستند", "صوره", "بطاقه", "شهاده"],
}
_POS, _NEG = [norm(w) for w in POS], [norm(w) for w in NEG]


def analyze(text: str, stars: int | None = None) -> dict:
    toks = norm(text).split()
    score = 0
    for i, tok in enumerate(toks):
        val = 1 if any(tok.startswith(p) or p in tok for p in _POS) else \
            -1 if any(tok.startswith(n) or n in tok for n in _NEG) else 0
        if val and i > 0 and toks[i - 1] in NEGATORS:
            val = -val  # "مش كويس" سلبي، "مش وحش" إيجابي
        score += val
    text_score = max(-1.0, min(1.0, score / 3)) if toks else 0.0
    final = text_score if stars is None else (0.6 * text_score + 0.4 * (stars - 3) / 2 if toks else (stars - 3) / 2)
    label = "positive" if final > 0.15 else "negative" if final < -0.15 else "neutral"
    joined = " ".join(toks)
    topics = [t for t, kws in TOPICS.items() if any(norm(k) in joined for k in kws)]
    return {"label": label, "score": round(final, 2), "topics": topics}
