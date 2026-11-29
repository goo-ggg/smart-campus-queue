# Smart Campus Queue — منظومة الطابور الذكي لخدمات شؤون الطلاب

كلية التربية النوعية — جامعة المنصورة

| المجلد | المحتوى |
|---|---|
| `backend/` | الخادم (FastAPI + PostgreSQL) والذكاء الاصطناعي (6 مكونات) و56 اختبارًا |
| `docs/book/` | كتاب المشروع PDF + مصدره (`python build.py`) |
| `docs/phases/` | شرح كل مرحلة بالشاشات والكود (11 PDF) |
| `docs/SCREENS-MATRIX.md` | مطابقة ميزات الشاشات مع الباك إند |

## التشغيل
```bash
cd backend
cp .env.example .env
docker compose up -d --build     # http://localhost:8000/docs
```
ملفات كشوف الطلاب (Excel) لا تُرفع على GitHub لأنها تحتوي أرقامًا قومية؛ تُوضع يدويًا في `backend/data/`.
