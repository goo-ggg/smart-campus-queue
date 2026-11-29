from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str = "postgresql+psycopg://scq:scq@localhost:5432/scq"
    nid_pepper: str = "change-me"
    jwt_secret: str = "change-me-too"
    access_minutes: int = 30
    refresh_days: int = 7
    timezone: str = "Africa/Cairo"

    # الطابور
    grace_minutes: int = 3          # مهلة الحضور بعد الاستدعاء
    max_requeues: int = 1           # عدد مرات الرجوع لآخر الطابور قبل الإلغاء
    near_turn_position: int = 3     # تنبيه "دورك قرّب" عندما يصبح الطالب ضمن أول N
    enable_sweeper: bool = True     # مهمة خلفية تنهي مهلة الحضور تلقائيًا

    # الملفات
    upload_dir: str = "uploads"
    max_upload_mb: int = 5

    # البريد (مجاني عبر أي SMTP مثل Gmail App Password) — اختياري
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_user: str | None = None
    smtp_password: str | None = None
    smtp_from: str | None = None
    frontend_url: str = "http://localhost:5173"

    kiosk_key: str = "change-me-kiosk"
    cors_origins: str = "http://localhost:5173"
    auto_create_tables: bool = False
    rate_limit_per_minute: int = 30
    model_dir: str = "ml_models"
    tessdata_dir: str | None = None   # مجلد موديلات Tesseract (الافتراضي في Docker: tessdata_best)
    enable_ocr: bool = True
    pdf_font: str = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    college_name: str = "كلية التربية النوعية — جامعة المنصورة"
    slot_minutes: int = 30
    peak_alert_threshold: int = 10
    daily_report_hour: int = 15
    wait_target_minutes: int = 15   # الحد الأقصى المستهدف للانتظار

    model_config = {"env_file": ".env"}


settings = Settings()
