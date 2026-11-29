using Microsoft.Extensions.Options;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using Scq.Api.Data;

namespace Scq.Api.Services;

/// <summary>المرحلة 8: مؤشرات الأداء، أداء الموظفين، تحليل التقييمات، لوحة اليوم، وPDF عربي.</summary>
public class StatsService(AppDbContext db, QueueService queue, IOptions<ScqOptions> opt)
{
    readonly ScqOptions o = opt.Value;

    static double? Avg(IEnumerable<double?> xs)
    {
        var v = xs.Where(x => x.HasValue).Select(x => x!.Value).ToList();
        return v.Count == 0 ? null : Math.Round(v.Average(), 1);
    }
    static int? Pct(double a, double b) => b == 0 ? null : (int)Math.Round(100 * a / b, MidpointRounding.ToEven);

    public List<Ticket> TicketsIn(DateOnly from, DateOnly to, int? deptId)
    {
        var q = db.Tickets.Where(t => t.Day >= from && t.Day <= to);
        if (deptId.HasValue) q = q.Where(t => t.Service.DepartmentId == deptId);
        return q.ToList();
    }

    List<Rating> RatingsFor(IEnumerable<int> ids)
    {
        var set = ids.ToList();
        return set.Count == 0 ? new() : db.Ratings.Where(r => set.Contains(r.TicketId)).ToList();
    }

    public object Overview(DateOnly from, DateOnly to, int? deptId)
    {
        var ts = TicketsIn(from, to, deptId);
        var ratings = RatingsFor(ts.Select(t => t.Id));
        var byStatus = ts.GroupBy(t => Json.Snake(t.Status)).ToDictionary(g => g.Key, g => g.Count());
        var closed = byStatus.GetValueOrDefault("done") + byStatus.GetValueOrDefault("no_show");
        var byHour = ts.GroupBy(t => Clock.ToLocal(t.CreatedAt).Hour).OrderBy(g => g.Key).ToList();
        var predErr = ts.Where(t => t.PredictedWaitMin.HasValue && t.CalledAt.HasValue)
            .Select(t => (double?)Math.Abs(t.PredictedWaitMin!.Value - Clock.Minutes(t.CreatedAt, t.CalledAt)!.Value));
        return new
        {
            from = from.ToString("yyyy-MM-dd"), to = to.ToString("yyyy-MM-dd"), total = ts.Count, by_status = byStatus,
            avg_wait_minutes = Avg(ts.Select(t => Clock.Minutes(t.CreatedAt, t.CalledAt))),
            avg_service_minutes = Avg(ts.Select(t => Clock.Minutes(t.ServingAt, t.FinishedAt))),
            no_show_rate = closed == 0 ? (double?)null : Math.Round(byStatus.GetValueOrDefault("no_show") / (double)closed, 3),
            avg_rating = Avg(ratings.Select(r => (double?)r.Stars)), ratings_count = ratings.Count,
            sentiment = ratings.Where(r => r.Sentiment != null).GroupBy(r => r.Sentiment!).ToDictionary(g => g.Key, g => g.Count()),
            wait_prediction_mae = Avg(predErr),
            by_hour = byHour.Select(g => new { hour = g.Key, tickets = g.Count() }),
            peak_hour = byHour.OrderByDescending(g => g.Count()).FirstOrDefault()?.Key,
            by_service = ts.GroupBy(t => t.Service.Name).OrderByDescending(g => g.Count()).Select(g => new
                { service = g.Key, tickets = g.Count(), avg_wait_minutes = Avg(g.Select(t => Clock.Minutes(t.CreatedAt, t.CalledAt))) }),
        };
    }

    public record StaffPerf(int UserId, string Name, int Served, double? AvgServiceMinutes, double? AvgRating);

    public List<StaffPerf> StaffPerformance(DateOnly from, DateOnly to, int? deptId)
    {
        var ts = TicketsIn(from, to, deptId).Where(t => t.Status == TicketStatus.Done && t.ServedBy != null).ToList();
        var ratings = RatingsFor(ts.Select(t => t.Id)).ToDictionary(r => r.TicketId, r => r.Stars);
        return ts.GroupBy(t => t.ServedBy!.Value).Select(g =>
        {
            var u = db.Users.Find(g.Key);
            return new StaffPerf(g.Key, u?.FullName ?? "", g.Count(), Avg(g.Select(t => Clock.Minutes(t.ServingAt, t.FinishedAt))),
                Avg(g.Select(t => ratings.TryGetValue(t.Id, out var s) ? (double?)s : null)));
        }).OrderByDescending(x => x.Served).ToList();
    }

    public object RatingsInsights(DateOnly from, DateOnly to, int? deptId)
    {
        var rs = RatingsFor(TicketsIn(from, to, deptId).Select(t => t.Id));
        var topics = rs.SelectMany(r => r.Topics ?? new()).GroupBy(x => x).ToDictionary(g => g.Key, g => g.Count());
        var neg = rs.Where(r => r.Sentiment == "negative").SelectMany(r => r.Topics ?? new()).GroupBy(x => x)
            .OrderByDescending(g => g.Count()).ToDictionary(g => g.Key, g => g.Count());
        return new
        {
            count = rs.Count, sentiment = rs.Where(r => r.Sentiment != null).GroupBy(r => r.Sentiment!).ToDictionary(g => g.Key, g => g.Count()),
            topics, complaint_topics = neg, stars = rs.GroupBy(r => r.Stars).ToDictionary(g => g.Key.ToString(), g => g.Count()),
        };
    }

    // ------------------------------------------------------------ لوحة اليوم (للشباك أو القسم)
    public record Period(int Done, int? Percent);
    public record Latest(string Student, int AcademicYear, int Stars, string Comment);
    public record RatingBlock(double? Avg, int Count, List<Latest> Latest);
    public record TopService(string Name, int Count, int? Percent);
    public record HourDone(int Hour, int Done);
    public record TodayDashboard(string Date, string Scope, int WaitingNow, [property: System.Text.Json.Serialization.JsonPropertyName("joined_last_15m")] int JoinedLast15m, int DoneToday, int DailyTarget,
        int? TargetPercent, int? DoneChangePercent, double? AvgWaitMinutes, int WaitTargetMinutes, int? WaitVsTargetPercent,
        int? AvgWaitChangePercent, double? AvgServiceMinutes, double? AvgServiceChangeMinutes, double? FastestMinutes,
        double? LongestMinutes, int? CallCompliancePercent, int? AttendancePercent, int NoShows, int Transfers,
        List<HourDone> Hourly, int? PeakHour, Dictionary<string, Period> Periods, List<TopService> TopServices,
        RatingBlock Rating, int ExpectedClearMinutes, string Recommendation);

    List<Ticket> DayTickets(DateOnly day, Counter? c, int? deptId)
    {
        var q = db.Tickets.Where(t => t.Day == day);
        if (c != null) { var ids = c.Services.Select(s => s.Id).ToList(); q = q.Where(t => ids.Contains(t.ServiceId)); }
        else if (deptId.HasValue) q = q.Where(t => t.Service.DepartmentId == deptId);
        return q.ToList();
    }

    public Task<TodayDashboard> Today(Counter? c, int? deptId)
    {
        var day = Clock.Today;
        var ts = DayTickets(day, c, deptId);
        var ys = DayTickets(day.AddDays(-1), c, deptId);
        var mine = ts.Where(t => c == null || t.CounterId == c.Id).ToList();
        var ymine = ys.Where(t => c == null || t.CounterId == c.Id).ToList();
        var done = mine.Where(t => t.Status == TicketStatus.Done).ToList();
        var yDone = ymine.Count(t => t.Status == TicketStatus.Done);
        var noShow = mine.Count(t => t.Status == TicketStatus.NoShow);
        var waits = mine.Where(t => t.CalledAt != null && t.ScheduledFor == null).Select(t => Clock.Minutes(t.CreatedAt, t.CalledAt));
        var yWait = Avg(ymine.Where(t => t.CalledAt != null && t.ScheduledFor == null).Select(t => Clock.Minutes(t.CreatedAt, t.CalledAt)));
        var svc = done.Select(t => Clock.Minutes(t.ServingAt, t.FinishedAt)!.Value).ToList();
        var ySvc = Avg(ymine.Where(t => t.Status == TicketStatus.Done).Select(t => Clock.Minutes(t.ServingAt, t.FinishedAt)));
        var onTime = done.Count(t => t.CalledAt.HasValue && t.ServingAt.HasValue && (t.ServingAt - t.CalledAt)!.Value.TotalSeconds <= o.GraceMinutes * 60);
        int waitingNow, active, target;
        if (c != null) { waitingNow = queue.CallableFor(c).Count; active = 1; target = c.DailyTarget; }
        else
        {
            waitingNow = ts.Count(t => t.Status == TicketStatus.Waiting);
            var cs = deptId.HasValue ? db.Counters.Where(x => x.DepartmentId == deptId).ToList() : db.Counters.ToList();
            active = Math.Max(1, cs.Count(x => x.IsOpen && !x.IsPaused));
            target = cs.Sum(x => x.DailyTarget); if (target == 0) target = 40;
        }
        var since = Clock.UtcNow.AddMinutes(-15);
        var byHour = done.GroupBy(t => Clock.ToLocal(t.FinishedAt!.Value).Hour).OrderBy(g => g.Key).ToList();
        var morning = byHour.Where(g => g.Key < 12).Sum(g => g.Count());
        var ratings = RatingsFor(done.Select(t => t.Id)).OrderByDescending(r => r.Id).ToList();
        var tmap = done.ToDictionary(t => t.Id);
        var tsIds = ts.Select(t => t.Id).ToList();
        var transfers = tsIds.Count == 0 ? 0 : db.TicketEvents.Count(e => e.Action == "transferred" && tsIds.Contains(e.TicketId));
        var avgWait = Avg(waits); var avgSvc = Avg(svc.Select(x => (double?)x));
        var unit = avgSvc ?? (c != null && c.Services.Count > 0 ? c.Services.Average(s => s.AvgMinutes) : 5);
        var d = new TodayDashboard(
            day.ToString("yyyy-MM-dd"), c?.Name ?? "department", waitingNow, ts.Count(t => t.CreatedAt >= since),
            done.Count, target, Pct(done.Count, target), Pct(done.Count - yDone, yDone),
            avgWait, o.WaitTargetMinutes, avgWait.HasValue ? Pct(avgWait.Value - o.WaitTargetMinutes, o.WaitTargetMinutes) : null,
            avgWait.HasValue && yWait is > 0 ? Pct(avgWait.Value - yWait.Value, yWait.Value) : null,
            avgSvc, avgSvc.HasValue && ySvc.HasValue ? Math.Round(avgSvc.Value - ySvc.Value, 1) : null,
            svc.Count > 0 ? Math.Round(svc.Min(), 1) : null, svc.Count > 0 ? Math.Round(svc.Max(), 1) : null,
            Pct(onTime, done.Count), Pct(done.Count, done.Count + noShow), noShow, transfers,
            byHour.Select(g => new HourDone(g.Key, g.Count())).ToList(),
            byHour.OrderByDescending(g => g.Count()).FirstOrDefault()?.Key,
            new() { ["morning"] = new(morning, Pct(morning, done.Count)), ["afternoon"] = new(done.Count - morning, Pct(done.Count - morning, done.Count)) },
            done.GroupBy(t => t.Service.Name).OrderByDescending(g => g.Count()).Take(5).Select(g => new TopService(g.Key, g.Count(), Pct(g.Count(), done.Count))).ToList(),
            new(Avg(ratings.Select(r => (double?)r.Stars)), ratings.Count, ratings.Take(3).Select(r => new Latest(
                string.Join(" ", tmap[r.TicketId].Student.FullName.Split(' ', StringSplitOptions.RemoveEmptyEntries).Take(2)),
                tmap[r.TicketId].Student.AcademicYear, r.Stars, r.Comment)).ToList()),
            (int)Math.Round(waitingNow * unit / active), "");
        return Task.FromResult(d with { Recommendation = Recommend(d) });
    }

    /// <summary>توصية تلقائية مختصرة من مؤشرات اليوم (قواعد قابلة للتفسير).</summary>
    public static string Recommend(TodayDashboard d)
    {
        var tips = new List<string>();
        if (d.AttendancePercent is < 85) tips.Add("نسبة الغياب عند النداء مرتفعة؛ يُنصح بتفعيل تنبيه «دورك قرّب» مبكرًا.");
        if (d.AvgWaitMinutes > d.WaitTargetMinutes)
            tips.Add($"متوسط الانتظار {d.AvgWaitMinutes} دقيقة أعلى من المستهدف ({d.WaitTargetMinutes})؛ يُنصح بفتح شباك إضافي في وقت الذروة.");
        if (d.WaitingNow > 0 && d.ExpectedClearMinutes > 60)
            tips.Add($"الطابور الحالي يحتاج حوالي {d.ExpectedClearMinutes} دقيقة؛ فكّر في تحويل جزء منه.");
        if (tips.Count == 0) tips.Add("الأداء اليوم جيد ومعدل الانتظار مستقر. استمر بنفس وتيرة النداء لتصفية الطابور قبل نهاية الدوام.");
        return string.Join(" ", tips);
    }

    public static List<string> TodayText(TodayDashboard d, string title)
    {
        var lines = new List<string>
        {
            title, $"التاريخ: {d.Date}", $"التذاكر المنجزة: {d.DoneToday} من {d.DailyTarget} ({d.TargetPercent ?? 0}%)",
            $"متوسط الانتظار: {d.AvgWaitMinutes ?? 0} دقيقة", $"متوسط زمن الخدمة: {d.AvgServiceMinutes ?? 0} دقيقة",
            $"نسبة الحضور عند النداء: {d.AttendancePercent ?? 0}%", $"الغياب: {d.NoShows}  |  التحويلات: {d.Transfers}",
            $"في الانتظار الآن: {d.WaitingNow} (متوقع الانتهاء خلال {d.ExpectedClearMinutes} دقيقة)",
            $"تقييم الطلاب: {(d.Rating.Avg?.ToString() ?? "-")} من 5 ({d.Rating.Count} تقييم)",
        };
        lines.AddRange(d.TopServices.Select(s => $"• {s.Name}: {s.Count} ({s.Percent}%)"));
        lines.Add($"التوصية: {d.Recommendation}");
        return lines;
    }

    /// <summary>PDF عربي (QuestPDF: تشكيل الحروف واتجاه من اليمين لليسار) بخط DejaVu المجاني.</summary>
    public byte[] TodayPdf(TodayDashboard d, string title)
    {
        if (!File.Exists(o.PdfFont)) throw new AppError(503, "خط PDF العربي غير مثبّت على السيرفر (fonts-dejavu-core)");
        QuestPDF.Drawing.FontManager.RegisterFontWithCustomName("ScqArabic", File.OpenRead(o.PdfFont));
        var lines = TodayText(d, title);
        return QuestPDF.Fluent.Document.Create(doc => doc.Page(p =>
        {
            p.Size(PageSizes.A4); p.Margin(36);
            p.DefaultTextStyle(t => t.FontFamily("ScqArabic").FontSize(12));
            p.ContentFromRightToLeft();
            p.Content().Column(col =>
            {
                for (var i = 0; i < lines.Count; i++)
                    col.Item().PaddingBottom(6).Text(lines[i]).FontSize(i == 0 ? 16 : 12).AlignRight();
            });
        })).GeneratePdf();
    }
}
