"""AI-2: توقع الزحام لكل ساعة في الأيام القادمة + عدد الشبابيك المقترح.
طريقة إحصائية قابلة للتفسير: متوسط الوصول لكل (يوم، ساعة) في آخر N أسابيع."""
from collections import Counter as Count
from datetime import timedelta
from math import ceil

UTILIZATION = 0.85  # لا نشغّل الموظف 100%
WEEKDAYS_AR = ["الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت", "الأحد"]


def forecast(arrivals_local: list, durations_min: list[float], fallback_avg_minutes: float, today,
             holidays: set, weeks: int = 8, days_ahead: int = 7) -> dict:
    """arrivals_local: أوقات الحجز (بتوقيت القاهرة) في آخر `weeks` أسابيع.
    durations_min: مدد الخدمة الفعلية بالدقائق. لا يحتاج أي بيانات شخصية."""
    arrivals = Count((t.weekday(), t.hour) for t in arrivals_local)
    svc = sum(durations_min) / len(durations_min) if durations_min else (fallback_avg_minutes or 5)
    days = []
    for i in range(days_ahead):
        d = today + timedelta(days=i)
        hours = []
        for h in range(24):
            exp = arrivals[(d.weekday(), h)] / weeks
            if exp >= 0.5:
                hours.append({"hour": h, "expected_tickets": round(exp, 1),
                              "recommended_counters": max(1, ceil(exp * svc / 60 / UTILIZATION))})
        peak = max(hours, key=lambda x: x["expected_tickets"], default=None)
        days.append({"date": d.isoformat(), "weekday": WEEKDAYS_AR[d.weekday()], "closed": d in holidays,
                     "hours": [] if d in holidays else hours,
                     "peak_hour": None if d in holidays or not peak else peak["hour"],
                     "expected_total": 0 if d in holidays else round(sum(x["expected_tickets"] for x in hours), 1)})
    return {"history_tickets": len(arrivals_local), "avg_service_minutes": round(svc, 1), "days": days}
