"""تدريب موديل وقت الانتظار من التذاكر الحقيقية في قاعدة البيانات:
  python -m scripts.train_wait_model
(للتدريب من CSV انظر ai/scripts/train_wait_model.py)"""
from app.ai_bridge import train_wait_model
from app.db import SessionLocal


def main():
    with SessionLocal() as db:
        print(train_wait_model(db))


if __name__ == "__main__":
    main()
