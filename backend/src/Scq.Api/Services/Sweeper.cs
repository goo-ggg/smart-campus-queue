using Microsoft.Extensions.Options;
using Scq.Api.Data;

namespace Scq.Api.Services;

/// <summary>مهمة خلفية كل 30 ثانية: تنهي مهلات الحضور، وتغلق تذاكر الأيام السابقة، وترسل تقرير اليوم بالبريد لمن فعّله.</summary>
public class Sweeper(IServiceScopeFactory scopes, IOptions<ScqOptions> opt, ILogger<Sweeper> log) : BackgroundService
{
    DateOnly? lastReport;

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        while (!stop.IsCancellationRequested)
        {
            await Task.Delay(TimeSpan.FromSeconds(30), stop);
            try { await SweepOnce(); }
            catch (Exception e) { log.LogError(e, "sweeper failed"); }
        }
    }

    public async Task SweepOnce()
    {
        using var scope = scopes.CreateScope();
        var sp = scope.ServiceProvider;
        var db = sp.GetRequiredService<AppDbContext>();
        var q = sp.GetRequiredService<QueueService>();
        foreach (var d in db.Departments.Where(d => d.IsActive).ToList()) q.ExpireCalled(d.Id);
        q.ExpirePastDays();
        var now = Clock.LocalNow;
        if (now.Hour >= opt.Value.DailyReportHour && lastReport != Clock.Today)
        {
            lastReport = Clock.Today;
            var stats = sp.GetRequiredService<StatsService>();
            var outbox = sp.GetRequiredService<Outbox>();
            foreach (var c in db.Counters.Where(c => c.OperatorId != null).ToList())
            {
                if (c.Operator?.Email is { Length: > 0 } email && c.Operator.Pref("daily_report_email", false))
                {
                    var d = await stats.Today(c, null);
                    outbox.Emails.Add((email, "ملخص الأداء اليومي", string.Join("\n", StatsService.TodayText(d, $"ملخص الأداء اليومي — {c.Name}"))));
                }
            }
        }
        await db.SaveChangesAsync();
        sp.GetRequiredService<Dispatcher>().Flush();
    }
}
