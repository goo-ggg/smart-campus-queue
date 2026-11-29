# Smart Campus Queue — منظومة الطابور الذكي لخدمات شؤون الطلاب

كلية التربية النوعية — جامعة المنصورة

## تنظيم المشروع (لغتان، كل لغة في مكانها)
```
smart-campus-queue/
├── backend/   الخادم — C# (ASP.NET Core 8 + EF Core + PostgreSQL) — 53 اختبار xUnit
├── ai/        الذكاء الاصطناعي — Python (scikit-learn + OpenCV + Tesseract) — 16 اختبار pytest
├── docs/      كتاب المشروع + شرح كل مرحلة بالشاشات
└── docker-compose.yml   تشغيل المنظومة كاملة بأمر واحد
```

```
 الواجهة (React)  ──HTTP/WebSocket──▶  backend (C#, :8000)  ──HTTP──▶  ai (Python, :8001)
                                            │
                                            ▼
                                     PostgreSQL (:5432)
```

| الجزء | اللغة | المسؤولية |
|---|---|---|
| `backend/` | C# | الحسابات والصلاحيات، الطابور والتذاكر، الشبابيك، الطلبات والمستندات، الإشعارات، التقارير (Excel/PDF)، شاشة العرض |
| `ai/` | Python | 6 مكونات: توقع الانتظار، توقع الزحام، المساعد العربي، جودة الصورة، تحليل المشاعر، قراءة المستندات (OCR) |

لو خدمة الذكاء الاصطناعي متوقفة، الخادم يكمل شغله (توقع بقاعدة بسيطة، رسالة بديلة للمساعد، رفع المستندات بدون فحص).

## التشغيل بأمر واحد (Docker)
```bash
cp .env.example .env        # وغيّر Scq__NidPepper و Scq__JwtSecret لقيم عشوائية طويلة
docker compose up -d --build
```
- الخادم + توثيق الواجهات: http://localhost:8000/docs
- خدمة الذكاء الاصطناعي: http://localhost:8001/docs

قيمة عشوائية للأسرار: `openssl rand -hex 32`

## التطوير بدون Docker
```bash
# 1) الذكاء الاصطناعي
cd ai && pip install -e ".[service,test]" && uvicorn service.main:app --port 8001
# 2) الخادم (SQLite تلقائيًا للتجربة)
cd backend/src/Scq.Api && dotnet run           # http://localhost:8000/docs
```

## الاختبارات
```bash
cd ai && pytest -q                                              # 16
cd backend && dotnet test                                       # 46 (+7 تكامل تتخطى بدون خدمة AI)
SCQ_TEST_AI_URL=http://localhost:8001 dotnet test               # 53 مع خدمة Python الحقيقية
```

ملفات كشوف الطلاب (Excel) لا تُرفع على GitHub لأنها تحتوي أرقامًا قومية؛ تُوضع يدويًا في `backend/data/`.
الرقم القومي لا يُخزَّن أبدًا: بصمة SHA-256 مع pepper + آخر 4 أرقام فقط.
