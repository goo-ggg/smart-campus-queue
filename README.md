# Smart Campus Queue — منظومة الطابور الذكي لخدمات شؤون الطلاب

كلية التربية النوعية — جامعة المنصورة

## تنظيم المشروع
```
smart-campus-queue/
├── backend/   الخادم (FastAPI + PostgreSQL) — 49 اختبارًا
├── ai/        مكتبة الذكاء الاصطناعي scq_ai (مستقلة عن الخادم) — 11 اختبارًا
└── docs/      كتاب المشروع + شرح كل مرحلة بالشاشات والكود
```

| المجلد | المسؤولية | يعتمد على |
|---|---|---|
| `ai/` | 6 مكونات ذكاء اصطناعي: توقع الانتظار، توقع الزحام، المساعد العربي، جودة الصورة، تحليل المشاعر، قراءة المستندات (OCR) | لا شيء من الخادم |
| `backend/` | الحسابات، الطابور، الموظف، الطلبات، الإشعارات، التقارير | `ai/` عبر ملف واحد: `backend/app/ai_bridge.py` |
| `docs/` | `book/SCQ-Project-Book.pdf` + `phases/Phase-*.pdf` + `SCREENS-MATRIX.md` | — |

## التشغيل (Docker — من جذر المشروع)
```bash
cp backend/.env.example backend/.env
docker compose -f backend/docker-compose.yml up -d --build     # http://localhost:8000/docs
```

## التطوير
```bash
python -m venv .venv && source .venv/bin/activate
pip install -e "ai[test]"                     # مكتبة الذكاء الاصطناعي
pip install -r backend/requirements.txt
cd ai && pytest -q                            # اختبارات الذكاء الاصطناعي وحدها
cd ../backend && PYTHONPATH=. pytest -q       # اختبارات الخادم
```

ملفات كشوف الطلاب (Excel) لا تُرفع على GitHub لأنها تحتوي أرقامًا قومية؛ تُوضع يدويًا في `backend/data/`.
