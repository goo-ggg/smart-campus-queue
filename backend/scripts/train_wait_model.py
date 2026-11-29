"""تدريب موديل وقت الانتظار:
  من القاعدة (تذاكر حقيقية):   python -m scripts.train_wait_model
  من بيانات وهمية (CSV):        python -m scripts.train_wait_model data/synthetic_tickets.csv"""
import csv
import sys

from app.ai.wait_model import rows_from_db, train
from app.db import SessionLocal


def main(path: str | None = None):
    if path:
        with open(path) as f:
            r = list(csv.reader(f))[1:]
        X, y = [[float(v) for v in row[:6]] for row in r], [float(row[6]) for row in r]
    else:
        with SessionLocal() as db:
            X, y = rows_from_db(db)
    print(train(X, y))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else None)
