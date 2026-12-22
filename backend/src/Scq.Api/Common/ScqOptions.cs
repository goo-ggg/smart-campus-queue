namespace Scq.Api;

/// <summary>كل الإعدادات (من appsettings.json أو متغيرات البيئة Scq__GraceMinutes=5 مثلًا).</summary>
public class ScqOptions
{
    public string NidPepper { get; set; } = "change-me";
    public string JwtSecret { get; set; } = "change-me-too-change-me-too-32chars!";
    public int AccessMinutes { get; set; } = 30;
    public int RefreshDays { get; set; } = 7;
    public int RememberDays { get; set; } = 30;
    public int GraceMinutes { get; set; } = 3;        // مهلة الحضور بعد الاستدعاء
    public int MaxRequeues { get; set; } = 1;
    public int NearTurnPosition { get; set; } = 3;
    public bool EnableSweeper { get; set; } = true;
    public string UploadDir { get; set; } = "uploads";
    public int MaxUploadMb { get; set; } = 5;
    public string? SmtpHost { get; set; }
    public int SmtpPort { get; set; } = 587;
    public string? SmtpUser { get; set; }
    public string? SmtpPassword { get; set; }
    public string? SmtpFrom { get; set; }
    public string? VapidPublicKey { get; set; }        // إشعارات الموبايل: cmd:vapid-keys يولّدهم
    public string? VapidPrivateKey { get; set; }
    public string VapidSubject { get; set; } = "mailto:team@smart-campus-queue.invalid";
    public string FrontendUrl { get; set; } = "http://localhost:5173";
    public string KioskKey { get; set; } = "change-me-kiosk";
    public string CorsOrigins { get; set; } = "http://localhost:5173";
    public int RateLimitPerMinute { get; set; } = 30;
    public string AiUrl { get; set; } = "http://localhost:8001";
    public bool EnableOcr { get; set; } = true;
    public string CollegeName { get; set; } = "كلية التربية النوعية — جامعة المنصورة";
    public int SlotMinutes { get; set; } = 30;
    public int PeakAlertThreshold { get; set; } = 10;
    public int DailyReportHour { get; set; } = 15;
    public int WaitTargetMinutes { get; set; } = 15;
    public string PdfFont { get; set; } = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf";
}
