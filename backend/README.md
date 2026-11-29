# Smart Campus Queue — Backend

الخادم: FastAPI + PostgreSQL. الذكاء الاصطناعي في مجلد `../ai` (مكتبة `scq_ai` المستقلة) ويُستدعى من `app/ai_bridge.py` فقط.

## تشغيل سريع (Docker)
```bash
cp .env.example .env      # غيّر القيم السرية
docker compose up -d --build   # يبني من جذر المشروع لأنه يحتاج مجلد ai/
```
- API: http://localhost:8000/docs

## تشغيل للتطوير (بدون Docker للـ API)
```bash
python -m venv .venv && source .venv/bin/activate
pip install -e ../ai -r requirements.txt
docker compose up -d db
alembic upgrade head
uvicorn app.main:app --reload
```

## تجهيز البيانات
```bash
PYTHONPATH=. ./scripts/import_all.sh                    # الطلاب: data/year1..4.xlsx
PYTHONPATH=. python -m scripts.seed_catalog             # الأقسام والخدمات والشبابيك
PYTHONPATH=. python -m scripts.seed_fake_staff 12       # موظفون وهميون (يطبع أرقامهم القومية الوهمية)
```

## الاختبارات
```bash
PYTHONPATH=. pytest -q
```

## الـ AI
توليد البيانات والتدريب من CSV في `../ai/scripts`. التدريب من تذاكر النظام الحقيقية:
```bash
PYTHONPATH=. python -m scripts.train_wait_model
```

## نسخ احتياطي
```bash
./scripts/backup.sh
```

الشرح الكامل في `../docs/`.
