# scq_ai — الذكاء الاصطناعي لمنظومة الطابور الذكي

باكدج Python **مستقلة** عن الباك إند: لا تعرف قاعدة البيانات. كل دالة تستقبل بيانات بسيطة وترجع نتيجة.
الباك إند (C#) يناديها عبر HTTP من خلال خدمة صغيرة `service/main.py` (منفذ 8001)، والطرف الآخر في C# هو
`backend/src/Scq.Api/Services/AiClient.cs`. لو الخدمة متوقفة الباك إند يكمل بقواعد بسيطة بدلها.

| الملف | المكوّن | المدخلات ← المخرجات |
|---|---|---|
| `wait_model.py` | AI-1 توقع وقت الانتظار | (الخدمة، متوسط المدة، من أمامك، الشبابيك، الوقت) ← دقائق |
| `forecast.py` | AI-2 توقع الزحام | أوقات الحجز السابقة + مدد الخدمة ← زحام كل ساعة وعدد الشبابيك |
| `assistant.py` | AI-3 مساعد الطالب | سؤال + كتالوج الخدمات ← إجابة عربية |
| `doc_quality.py` | AI-4 جودة الصورة | صورة ← دقة/إضاءة/وضوح |
| `sentiment.py` | AI-5 تحليل المشاعر | تعليق + نجوم ← إيجابي/سلبي + الموضوع |
| `ocr.py` | AI-6 قراءة المستندات | صورة/PDF ← نوع المستند، مطابقة الرقم القومي، رقم العملية والمبلغ |
| `synthetic.py` | بيانات تدريب | محاكاة طابور بلا بيانات شخصية |
| `text.py` | أدوات | توحيد الكتابة العربية |
| `models/digits.joblib` | موديل | قارئ الأرقام العربية الهندية (٠-٩) |

## التثبيت والاختبار
```bash
cd ai
pip install -e ".[test]"
sudo apt install tesseract-ocr tesseract-ocr-ara poppler-utils   # لقراءة المستندات
pytest -q
```

## تشغيل الخدمة (للباك إند)
```bash
pip install -e ".[service]"
uvicorn service.main:app --port 8001        # http://localhost:8001/docs
```

| المسار | المكوّن |
|---|---|
| `POST /wait/predict` ، `POST /wait/train` | AI-1 |
| `POST /forecast` | AI-2 |
| `POST /assistant` | AI-3 |
| `POST /documents/analyze` | AI-4 + AI-6 (يرجع أرقامًا مرشحة يقارنها C# بالبصمة ثم يحذفها) |
| `POST /sentiment` | AI-5 |

## السكربتات
```bash
python scripts/gen_synthetic_tickets.py 120 data/synthetic_tickets.csv
python scripts/train_wait_model.py data/synthetic_tickets.csv
python scripts/train_digits.py fonts/        # إعادة تدريب قارئ الأرقام
```

## مثال
```python
from scq_ai import sentiment, ocr
sentiment.analyze("الخدمة سريعة ومنظمة", stars=5)
ocr.analyze(open("id.jpg", "rb").read(), "image/jpeg", "national_id", is_owner=lambda nid: nid == "...")
```
