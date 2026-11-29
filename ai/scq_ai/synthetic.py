"""محاكاة طابور واقعية لتوليد بيانات تدريب بلا أي بيانات شخصية (لموديل توقع الانتظار)."""
import random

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
