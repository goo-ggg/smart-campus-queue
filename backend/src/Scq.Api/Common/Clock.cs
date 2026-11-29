namespace Scq.Api;

/// <summary>كل الأوقات في القاعدة UTC؛ «اليوم» ومواعيد العمل بتوقيت القاهرة.</summary>
public static class Clock
{
    public static TimeZoneInfo Cairo { get; set; } = TimeZoneInfo.FindSystemTimeZoneById("Africa/Cairo");
    public static Func<DateTime> UtcSource { get; set; } = () => DateTime.UtcNow;   // قابل للتغيير في الاختبارات
    public static DateTime UtcNow => DateTime.SpecifyKind(UtcSource(), DateTimeKind.Utc);
    public static DateTime LocalNow => TimeZoneInfo.ConvertTimeFromUtc(UtcNow, Cairo);
    public static DateOnly Today => DateOnly.FromDateTime(LocalNow);
    public static DateTime ToLocal(DateTime utc) => TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utc, DateTimeKind.Utc), Cairo);
    public static DateTime ToUtc(DateOnly day, TimeOnly t) =>
        TimeZoneInfo.ConvertTimeToUtc(day.ToDateTime(t, DateTimeKind.Unspecified), Cairo);
    /// <summary>0 = الاثنين ... 6 = الأحد (نفس ترقيم Python)</summary>
    public static int Weekday(DateOnly d) => ((int)d.DayOfWeek + 6) % 7;
    public static double? Minutes(DateTime? a, DateTime? b) => a.HasValue && b.HasValue ? (b.Value - a.Value).TotalMinutes : null;
}
