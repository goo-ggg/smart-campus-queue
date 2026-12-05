# Smart Campus Queue — منظومة الطابور الذكي لخدمات شؤون الطلاب

كلية التربية النوعية — جامعة المنصورة

## تنظيم المشروع (لغتان، كل لغة في مكانها)
```
smart-campus-queue/
├── backend/   الخادم — C# (ASP.NET Core 8 + EF Core + PostgreSQL) — 56 اختبار xUnit
├── ai/        الذكاء الاصطناعي — Python (scikit-learn + OpenCV + Tesseract) — 18 اختبار pytest
├── frontend/  الواجهة — React + Vite (تتنشر على Vercel)
├── docs/book/ كتاب المشروع (PDF + مصدره)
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

**كتالوج الخدمات** مطابق لـ«دليل مستندات خدمات الطالب»: 6 أقسام و36 خدمة. لكل مستند درجة إلزام (إلزامي / مشروط / اختياري)
وطريقة تقديم (رفع ملف / بيانات داخل الطلب / يصدره النظام / اعتماد إلكتروني). يُنشأ بأمر `cmd:seed-catalog`، والرسوم تُضبط من لوحة الأدمن.
بوابة الدفع الإلكتروني غير مفعّلة حاليًا: السداد يُسجَّل يدويًا (برقم مرجعي أو نقدي) والفاتورة والإيصال مسجلان كبنود «يصدرها النظام».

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
cd ai && pytest -q                                              # 18
cd backend && dotnet test                                       # 49 (+7 تكامل تتخطى بدون خدمة AI)
SCQ_TEST_AI_URL=http://localhost:8001 dotnet test               # 56 مع خدمة Python الحقيقية
```

ملفات كشوف الطلاب (Excel) لا تُرفع على GitHub لأنها تحتوي أرقامًا قومية؛ تُوضع يدويًا في `backend/data/`.
الرقم القومي لا يُخزَّن أبدًا: بصمة SHA-256 مع pepper + آخر 4 أرقام فقط.

## النشر بدون ترمنال (Render + Neon + Vercel)
1. **قاعدة البيانات:** مشروع PostgreSQL على Neon، وانسخ الاتصال بصيغة Npgsql:
   `Host=...;Database=...;Username=...;Password=...;SSL Mode=Require`.
2. **الباك على Render:** Web Service من الريبو، Runtime = Docker، Dockerfile Path = `backend/Dockerfile`، Docker Context = `.`.
   متغيرات البيئة:
   | المتغير | القيمة |
   |---|---|
   | `ConnectionStrings__Default` | اتصال Neon |
   | `Scq__JwtSecret` | نص سري طويل (32+ حرف) |
   | `Scq__NidPepper` | نص سري ثابت — **لا يتغير بعد استيراد الطلبة** |
   | `Scq__AutoMigrate` | `true` |
   | `Scq__AutoSeed` | `true` (ينشئ الأقسام والخدمات عند أول تشغيل) |
   | `Scq__BootstrapAdminNid` / `Scq__BootstrapAdminPassword` | رقم قومي (14 رقم) وكلمة مرور (8+) لأول أدمن |
   | `Scq__CorsOrigins` / `Scq__FrontendUrl` | رابط موقع Vercel |
   | `Scq__AiUrl` | اختياري (خدمة الذكاء الاصطناعي) |
   | `PORT` | `8000` |
3. **الفرونت على Vercel:** Root Directory = `frontend`، و`VITE_API_URL` = رابط الباك HTTPS.
4. ادخل بحساب الأدمن، وارفع كشوف الطلبة والموظفين عبر `POST /admin/students/import?year=1` و`POST /admin/staff/import`.
5. بعد تجهيز أول أدمن احذف `Scq__BootstrapAdminPassword` من الإعدادات.
