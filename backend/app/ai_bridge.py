"""الجسر بين الباك إند ومكتبة الذكاء الاصطناعي المستقلة scq_ai (مجلد ai/ في المشروع).

الذكاء الاصطناعي لا يعرف شيئًا عن قاعدة البيانات أو FastAPI؛ هذا الملف وحده هو من:
1) يجلب البيانات من القاعدة ويحوّلها لبيانات بسيطة (أرقام، نصوص، قوائم).
2) يستدعي دوال scq_ai ويرجع النتيجة للمسارات.
أي تغيير في طريقة تخزين البيانات يُعدَّل هنا فقط دون لمس كود الذكاء الاصطناعي."""
from datetime import timedelta

from scq_ai import assistant, doc_quality, forecast, ocr, sentiment, wait_model

from .config import settings
from .models import Holiday, Service, Ticket, TicketStatus, hash_nid
from .timeutil import local_now, to_local

wait_model.MODEL_DIR = settings.model_dir

check_quality = doc_quality.check          # AI-4
analyze_sentiment = sentiment.analyze      # AI-5


# ------------------------------------------------------------------ AI-1 توقع وقت الانتظار
def predict_wait(service: Service, ahead: int, open_counters: int, when) -> float | None:
    return wait_model.predict(service.id, service.avg_minutes, ahead, open_counters, when)


def training_rows(db):
    """بيانات تدريب بلا أي بيانات شخصية: ميزات وقت الحجز + الانتظار الفعلي."""
    q = (db.query(Ticket, Service.avg_minutes).join(Service, Ticket.service_id == Service.id)
         .filter(Ticket.called_at.isnot(None), Ticket.ahead_at_booking.isnot(None))
         .order_by(Ticket.created_at))
    X, y = [], []
    for t, avg in q:
        X.append(wait_model.feature_row(t.ahead_at_booking, t.open_counters_at_booking or 0, avg,
                                        to_local(t.created_at), t.service_id))
        y.append((t.called_at - t.created_at).total_seconds() / 60)
    return X, y


def train_wait_model(db) -> dict:
    return wait_model.train(*training_rows(db))


# ------------------------------------------------------------------ AI-2 توقع الزحام
def forecast_department(db, dept_id: int, weeks: int = 8, days_ahead: int = 7) -> dict:
    today = local_now().date()
    ts = (db.query(Ticket).join(Service, Ticket.service_id == Service.id)
          .filter(Service.department_id == dept_id, Ticket.day >= today - timedelta(weeks=weeks), Ticket.day < today,
                  Ticket.status != TicketStatus.cancelled).all())
    avgs = [s.avg_minutes for s in db.query(Service).filter_by(department_id=dept_id)]
    res = forecast.forecast(
        arrivals_local=[to_local(t.created_at) for t in ts],
        durations_min=[(t.finished_at - t.serving_at).total_seconds() / 60 for t in ts if t.finished_at and t.serving_at],
        fallback_avg_minutes=sum(avgs) / len(avgs) if avgs else 5, today=today,
        holidays={h.day for h in db.query(Holiday).filter(Holiday.day >= today)}, weeks=weeks, days_ahead=days_ahead)
    return {"department_id": dept_id, **res}


# ------------------------------------------------------------------ AI-3 المساعد
def assistant_answer(db, question: str, wait_info=None) -> dict:
    services = [{"id": s.id, "name": s.name, "description": s.description, "department": s.department.name,
                 "avg_minutes": s.avg_minutes,
                 "documents": [{"name": d.name, "is_mandatory": d.is_mandatory} for d in s.required_documents]}
                for s in db.query(Service).filter_by(is_active=True)]
    return assistant.answer(question, services, wait_info)


# ------------------------------------------------------------------ AI-6 قراءة المستندات
def read_document(data: bytes, content_type: str, required_doc_name: str | None, student, fee: float | None) -> dict:
    """التحقق من الرقم القومي يتم بمقارنة بصمته فقط؛ scq_ai لا يرى بصمة الطالب ولا يخزّن الرقم."""
    return ocr.analyze(data, content_type, ocr.expected_kind(required_doc_name),
                       is_owner=lambda nid: hash_nid(nid) == student.nid_hash, fee=fee,
                       tessdata_dir=settings.tessdata_dir)
