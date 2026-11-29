"""بيانات تذاكر وهمية بلا أي بيانات شخصية لتدريب/تجربة موديل الانتظار.
محاكاة طابور حقيقية (متعدد الشبابيك، FIFO) بأنماط زحام واقعية.
python -m scripts.gen_synthetic_tickets [عدد الأيام] [ملف الخرج]"""
import csv
import random
import sys

SERVICES = [(1, 5), (2, 8), (3, 12), (4, 4)]  # (service_id, avg_minutes)
HOUR_PROFILE = {9: 1.0, 10: 1.8, 11: 1.6, 12: 1.2, 13: 0.7}  # الذروة 10-11


def simulate(days: int = 120, seed: int = 0):
    rng = random.Random(seed)
    rows = []
    for day in range(days):
        weekday = day % 7
        if weekday in (4, 5):  # الجمعة والسبت إجازة
            continue
        season = 2.0 if day % 60 < 10 else 1.0  # بداية الترم زحمة
        for sid, avg in SERVICES:
            c = rng.choice([1, 2, 2, 3])
            arrivals = []
            for h, mult in HOUR_PROFILE.items():
                rate = (60 / avg) * c * 0.55 * mult * season  # تذاكر/ساعة (الذروة ≈ طاقة الشبابيك)
                t = h * 60.0
                while True:
                    t += rng.expovariate(rate / 60)
                    if t >= (h + 1) * 60:
                        break
                    arrivals.append(t)
            free = [0.0] * c
            starts = []
            for a in arrivals:
                i = min(range(c), key=lambda k: free[k])
                start = max(a, free[i])
                free[i] = start + rng.gammavariate(2, avg / 2)
                ahead = sum(1 for s in starts if s > a)
                starts.append(start)
                rows.append([ahead, c, avg, int(a // 60), weekday, sid, round(start - a, 2)])
    return rows


def main(days=120, path="data/synthetic_tickets.csv"):
    rows = simulate(days)
    with open(path, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["ahead", "open_counters", "avg_minutes", "hour", "weekday", "service_id", "wait_minutes"])
        w.writerows(rows)
    print(f"{len(rows)} تذكرة وهمية → {path}")


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 120, sys.argv[2] if len(sys.argv) > 2 else "data/synthetic_tickets.csv")
