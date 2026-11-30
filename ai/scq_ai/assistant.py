"""AI-3: مساعد الطالب (عربي، مجاني، بدون LLM خارجي).
بحث دلالي تقريبي (TF-IDF على حروف) في كتالوج الخدمات والأسئلة الشائعة.
لا يخترع إجابات: إن لم يجد تطابقًا كافيًا يحيل للموظف."""
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from .text import norm

THRESHOLD = 0.22

FAQ = [
    ("ازاي احجز دور حجز تذكرة", "من صفحة الخدمات اختر القسم ثم الخدمة واضغط «احجز دورك». ستصلك تذكرة برقم وكود QR."),
    ("فاتني الدور مجتش في المعاد اتاخرت على الشباك",
     "لو لم تحضر خلال مهلة الحضور بعد الاستدعاء، تذكرتك ترجع لآخر الطابور مرة واحدة، وبعدها تُلغى."),
    ("الغي التذكره الغاء الحجز", "من «تذكرتي» اضغط «إلغاء». يمكنك أيضًا التأجيل لآخر الطابور مرة واحدة."),
    ("مواعيد العمل امتى بتفتحوا ساعات العمل الاجازات",
     "مواعيد كل قسم ظاهرة في صفحة الخدمات، والحجز يُغلق تلقائيًا خارج المواعيد وفي الإجازات."),
    ("نسيت كلمه السر الباسورد", "اضغط «نسيت كلمة المرور» واكتب رقمك القومي، وسيصلك رابط على بريدك المسجّل."),
    ("المستندات اترفضت الورق مرفوض", "افتح الطلب لتعرف سبب الرفض، ثم ارفع نسخة أوضح من المستند."),
    ("كود qr فايدته ايه", "الموظف يمسح كود QR عند الشباك للتأكد أن التذكرة تخصك."),
    ("مش معايا موبايل", "يمكنك الحجز من شاشة الكشك في الكلية بالكود الجامعي والرقم القومي وطباعة تذكرة."),
    ("احجز لحد تاني صاحبي", "الحجز شخصي: كل طالب يحجز بحسابه أو من الكشك ببياناته."),
]


def _service_text(s: dict) -> str:
    docs = " ".join(d["name"] for d in s["documents"])
    return f"{s['name']} {s['name']} {s['description']} {s['department']} {docs}"


def answer(question: str, services: list[dict], wait_info=None) -> dict:
    """services: [{id, name, description, department, avg_minutes, documents: [{name, is_mandatory}]}]
    wait_info(service_id) → {"ahead", "minutes"} اختياري."""
    items = [("service", s, _service_text(s)) for s in services] + [("faq", f, f[0]) for f in FAQ]
    if not items:
        return {"answer": "لا توجد خدمات مسجّلة بعد.", "confidence": 0.0, "matched": None, "suggestions": []}
    corpus = [norm(t) for _, _, t in items]
    vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4), sublinear_tf=True).fit(corpus + [norm(question)])
    sims = cosine_similarity(vec.transform([norm(question)]), vec.transform(corpus))[0]
    order = sims.argsort()[::-1]
    best = order[0]
    suggestions = [items[i][1]["name"] for i in order[:5] if items[i][0] == "service"][:3]
    conf = float(sims[best])
    if conf < THRESHOLD:
        return {"answer": "لم أفهم سؤالك بدقة. جرّب اسم الخدمة (مثل «إثبات قيد») أو تواصل مع موظف شؤون الطلاب.",
                "confidence": round(conf, 2), "matched": None, "suggestions": suggestions}
    kind, obj, _ = items[best]
    if kind == "faq":
        return {"answer": obj[1], "confidence": round(conf, 2), "matched": {"type": "faq"}, "suggestions": []}
    s = obj
    label = {"conditional": " (عند الحاجة)", "optional": " (اختياري)"}
    docs = "، ".join(d["name"] + label.get(d.get("requirement") or ("mandatory" if d.get("is_mandatory", True) else "optional"), "")
                    + (" (يصدره النظام)" if d.get("method") == "system" else "") for d in s["documents"])
    text = f"خدمة «{s['name']}» تتبع {s['department']}. "
    text += f"المستندات المطلوبة: {docs}. " if docs else "لا تحتاج مستندات مسبقة. "
    text += f"متوسط مدة الخدمة {s['avg_minutes']} دقائق."
    if wait_info:
        w = wait_info(s["id"])
        text += f" حاليًا في الانتظار {w['ahead']}، والانتظار المتوقع حوالي {w['minutes']:.0f} دقيقة."
    return {"answer": text, "confidence": round(conf, 2),
            "matched": {"type": "service", "id": s["id"], "name": s["name"]},
            "suggestions": [x for x in suggestions if x != s["name"]]}
