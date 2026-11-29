"""تدريب موديل وقت الانتظار من ملف CSV (بيانات وهمية أو مصدَّرة من النظام):
  python scripts/train_wait_model.py data/synthetic_tickets.csv
للتدريب من تذاكر النظام الحقيقية استخدم من الباك إند: python -m scripts.train_wait_model"""
import csv
import sys

from scq_ai.wait_model import train


def main(path: str):
    with open(path) as f:
        r = list(csv.reader(f))[1:]
    print(train([[float(v) for v in row[:6]] for row in r], [float(row[6]) for row in r]))


if __name__ == "__main__":
    main(sys.argv[1])
