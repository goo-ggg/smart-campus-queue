"""خدمة الذكاء الاصطناعي (Python) — يستدعيها الباك إند (C#) عبر HTTP داخل الشبكة الداخلية لـ Docker.

كل مسار هنا غلاف رفيع حول دوال مكتبة scq_ai. لا قاعدة بيانات ولا بيانات شخصية مخزّنة:
- الرقم القومي: الخدمة لا تعرف بصمة الطالب؛ ترجع «أرقامًا مرشحة» يقارنها الباك إند بالبصمة ثم يتخلص منها.
تشغيل محلي: uvicorn service.main:app --port 8001  (من داخل مجلد ai/)"""
from datetime import date, datetime

from fastapi import FastAPI, File, Form, UploadFile
from pydantic import BaseModel, Field

from scq_ai import assistant, doc_quality, forecast, ocr, sentiment, wait_model

app = FastAPI(title="Smart Campus Queue — AI Service", version="1.0.0")
MAX_UPLOAD = 6 * 1024 * 1024


@app.get("/health")
def health():
    return {"status": "ok", "ocr_available": ocr.available()}


# ------------------------------------------------------------------ AI-1 توقع وقت الانتظار
class WaitIn(BaseModel):
    service_id: int
    avg_minutes: float
    ahead: int = Field(ge=0)
    open_counters: int = Field(ge=0)
    when: datetime  # بتوقيت القاهرة


@app.post("/wait/predict")
def wait_predict(b: WaitIn):
    return {"minutes": wait_model.predict(b.service_id, b.avg_minutes, b.ahead, b.open_counters, b.when)}


class TrainRow(BaseModel):
    ahead: int
    open_counters: int
    avg_minutes: float
    when: datetime
    service_id: int
    wait_minutes: float


class TrainIn(BaseModel):
    rows: list[TrainRow]


@app.post("/wait/train")
def wait_train(b: TrainIn):
    X = [wait_model.feature_row(r.ahead, r.open_counters, r.avg_minutes, r.when, r.service_id) for r in b.rows]
    return wait_model.train(X, [r.wait_minutes for r in b.rows])


# ------------------------------------------------------------------ AI-2 توقع الزحام
class ForecastIn(BaseModel):
    arrivals_local: list[datetime]
    durations_min: list[float] = []
    fallback_avg_minutes: float = 5
    today: date
    holidays: list[date] = []
    weeks: int = Field(8, ge=1, le=52)
    days_ahead: int = Field(7, ge=1, le=31)


@app.post("/forecast")
def do_forecast(b: ForecastIn):
    return forecast.forecast(b.arrivals_local, b.durations_min, b.fallback_avg_minutes, b.today, set(b.holidays),
                             b.weeks, b.days_ahead)


# ------------------------------------------------------------------ AI-3 المساعد
class DocItem(BaseModel):
    name: str
    is_mandatory: bool = True
    requirement: str | None = None   # mandatory | conditional | optional
    method: str = "upload"           # upload | data | system | approval


class ServiceItem(BaseModel):
    id: int
    name: str
    description: str = ""
    department: str
    avg_minutes: float
    documents: list[DocItem] = []


class Wait(BaseModel):
    ahead: int
    minutes: float


class AssistantIn(BaseModel):
    question: str = Field(min_length=2, max_length=500)
    services: list[ServiceItem]
    waits: dict[int, Wait] = {}


@app.post("/assistant")
def do_assistant(b: AssistantIn):
    services = [s.model_dump() for s in b.services]
    waits = {k: v.model_dump() for k, v in b.waits.items()}
    return assistant.answer(b.question, services, (lambda sid: waits[sid]) if waits else None)


# ------------------------------------------------------------------ AI-5 المشاعر
class SentimentIn(BaseModel):
    text: str = ""
    stars: int | None = Field(None, ge=1, le=5)


@app.post("/sentiment")
def do_sentiment(b: SentimentIn):
    return sentiment.analyze(b.text, b.stars)


# ------------------------------------------------------------------ AI-4 + AI-6 المستندات
@app.post("/documents/analyze")
async def analyze_document(file: UploadFile = File(...), content_type: str = Form(...),
                           required_doc_name: str | None = Form(None), fee: float | None = Form(None),
                           check_nid: bool = Form(False), run_ocr: bool = Form(True)):
    """جودة الصورة + قراءة المستند. لو check_nid: نرجع nid_candidates ليقارنها الباك إند ببصمة الطالب."""
    data = await file.read(MAX_UPLOAD + 1)
    quality = doc_quality.check(data, content_type)
    if not run_ocr or len(data) > MAX_UPLOAD:
        return {"quality": quality}
    candidates: list[str] = []

    def collect(nid: str) -> bool:
        if nid not in candidates and len(candidates) < 500:
            candidates.append(nid)
        return False  # القرار النهائي للباك إند بعد مقارنة البصمة

    try:
        res = ocr.analyze(data, content_type, ocr.expected_kind(required_doc_name),
                          is_owner=collect if check_nid else None, fee=fee)
    except Exception as e:  # القراءة الآلية لا يجب أن تمنع الرفع
        res = {"available": True, "error": type(e).__name__, "issues": ["تعذّرت القراءة الآلية — يراجعه الموظف"]}
    if check_nid and "national_id" in res:
        res["nid_candidates"] = candidates
    return {"quality": quality, "ocr": res}
