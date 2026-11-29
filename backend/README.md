# Smart Campus Queue — Backend

نظام طوابير وحجز دور لشؤون الطلاب. FastAPI + PostgreSQL، وكل الـ AI محلي ومجاني (scikit-learn).

## تشغيل سريع (Docker)
```bash
cp .env.example .env      # غيّر القيم السرية
docker compose up -d --build
```
- API: http://localhost:8000/docs

## تشغيل للتطوير (بدون Docker للـ API)
```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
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
```bash
PYTHONPATH=. python -m scripts.gen_synthetic_tickets 120         # بيانات وهمية بلا بيانات شخصية
PYTHONPATH=. python -m scripts.train_wait_model data/synthetic_tickets.csv
PYTHONPATH=. python -m scripts.train_wait_model                  # من التذاكر الحقيقية لاحقًا
```

## نسخ احتياطي
```bash
./scripts/backup.sh
```

الشرح الكامل في `docs/`.
