"""بيانات تذاكر وهمية بلا أي بيانات شخصية لتدريب/تجربة موديل الانتظار.
python scripts/gen_synthetic_tickets.py [عدد الأيام] [ملف الخرج]"""
import csv
import sys

from scq_ai.synthetic import simulate


def main(days=120, path="data/synthetic_tickets.csv"):
    rows = simulate(days)
    with open(path, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["ahead", "open_counters", "avg_minutes", "hour", "weekday", "service_id", "wait_minutes"])
        w.writerows(rows)
    print(f"{len(rows)} تذكرة وهمية → {path}")


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 120, sys.argv[2] if len(sys.argv) > 2 else "data/synthetic_tickets.csv")
