"""AI-1: توقع وقت الانتظار (scikit-learn، محلي ومجاني).
يُستخدم فقط إذا تفوّق على القاعدة البسيطة (عدد من أمامك × متوسط الخدمة ÷ الشبابيك)."""
import os
from datetime import datetime

import joblib
import numpy as np
from sklearn.ensemble import GradientBoostingRegressor
from sklearn.metrics import mean_absolute_error

from datetime import timezone

FEATURES = ["ahead", "open_counters", "avg_minutes", "hour", "weekday", "service_id", "rule_minutes"]
_cache: dict = {"model": None, "mtime": None}


MODEL_DIR = os.environ.get("SCQ_MODEL_DIR", "ml_models")  # يضبطه الباك إند من إعداداته


def model_path() -> str:
    return os.path.join(MODEL_DIR, "wait_model.joblib")


def _load():
    p = model_path()
    if not os.path.exists(p):
        _cache["model"] = None
        return None
    m = os.path.getmtime(p)
    if _cache["mtime"] != m:
        _cache["model"], _cache["mtime"] = joblib.load(p), m
    return _cache["model"]


def rule(row) -> float:
    return row[0] * row[2] / max(1, row[1])


def feature_row(ahead, oc, avg, when: datetime, service_id) -> list[float]:
    return [ahead, oc, avg, when.hour, when.weekday(), service_id]


def _with_rule(X) -> np.ndarray:
    """الموديل يتعلم تصحيح القاعدة البسيطة بدل ما يبدأ من الصفر."""
    X = np.asarray(X, float)
    return np.c_[X, [rule(r) for r in X]]


def predict(service_id: int, avg_minutes: float, ahead: int, oc: int, when: datetime) -> float | None:
    """الوقت المتوقع بالدقائق، أو None لو لا يوجد موديل معتمد (فيستخدم الباك إند القاعدة البسيطة)."""
    if ahead == 0:
        return None  # القاعدة تكفي
    bundle = _load()
    if not bundle:
        return None
    x = _with_rule([feature_row(ahead, oc, avg_minutes, when, service_id)])
    return max(0.0, float(bundle["model"].predict(x)[0]))


def train(X, y, min_rows: int = 200, save: bool = True) -> dict:
    if len(X) < min_rows:
        return {"trained": False, "reason": f"بيانات غير كافية ({len(X)} من {min_rows})"}
    X, y = _with_rule(X), np.asarray(y, float)
    cut = int(len(X) * 0.8)  # تقسيم زمني: ندرّب على الماضي ونختبر على الأحدث
    # loss=absolute_error لأن المقياس الذي نحكم به هو متوسط الخطأ المطلق بالدقائق
    model = GradientBoostingRegressor(loss="absolute_error", n_estimators=300, max_depth=3,
                                      learning_rate=0.05, random_state=0)
    model.fit(X[:cut], y[:cut])
    mae = mean_absolute_error(y[cut:], np.clip(model.predict(X[cut:]), 0, None))
    base = mean_absolute_error(y[cut:], X[cut:, -1])
    result = {"trained": True, "rows": len(X), "mae_minutes": round(mae, 2),
              "baseline_mae_minutes": round(base, 2), "used": bool(mae < base)}
    if save and mae < base:
        os.makedirs(MODEL_DIR, exist_ok=True)
        joblib.dump({"model": model, "features": FEATURES, "trained_at": datetime.now(timezone.utc).isoformat(), **result},
                    model_path())
    return result
