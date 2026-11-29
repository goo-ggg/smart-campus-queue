using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scq.Api.Data;
using Scq.Api.Services;

namespace Scq.Api.Controllers;

/// <summary>كتالوج عام للطلاب (بدون تسجيل دخول): الأقسام والخدمات والرسوم والشروط والانتظار والازدحام والمواعيد.</summary>
[Route("catalog")]
public class CatalogController(AppDbContext db, QueueService queue, IAiClient ai) : ApiController
{
    static readonly string[] WeekdaysAr = { "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت", "الأحد" };

    async Task<Dictionary<string, object?>> ServiceView(Service s)
    {
        var ahead = queue.QueueFor(new[] { s.Id }).Count;
        var est = await queue.EstimateWait(s, ahead);
        return new()
        {
            ["id"] = s.Id, ["name"] = s.Name, ["description"] = s.Description, ["prefix"] = s.Prefix, ["category"] = s.Category,
            ["avg_minutes"] = s.AvgMinutes, ["fee"] = s.Fee, ["payment_note"] = s.PaymentNote,
            ["conditions"] = (s.Conditions ?? new()).Select(c => c.Label).ToList(),
            ["counters"] = s.Counters.OrderBy(c => c.Id).Select(c => c.Name).ToList(),
            ["waiting"] = ahead, ["estimated_minutes"] = est.Minutes, ["estimated_range"] = est.Range, ["open_counters"] = est.OpenCounters,
            ["required_documents"] = s.RequiredDocuments.Select(d => new { id = d.Id, name = d.Name, is_mandatory = d.IsMandatory }).ToList(),
        };
    }

    /// <summary>«مؤشر الازدحام الحالي».</summary>
    Dictionary<string, object?> LiveInfo(Department d)
    {
        var waiting = queue.QueueFor(d.Services.Select(s => s.Id)).Count;
        var active = d.Counters.Count(c => c.IsOpen && !c.IsPaused);
        var avg = d.Services.Count > 0 ? d.Services.Average(s => s.AvgMinutes) : 5;
        var pct = Math.Min(100, (int)Math.Round(waiting * avg / (Math.Max(1, active) * 60) * 100));
        var open = queue.DepartmentOpen(d);
        var label = !open ? "closed" : waiting == 0 ? "instant" : pct >= 70 ? "high" : waiting * avg / Math.Max(1, active) <= 5 ? "fast" : "available";
        return new()
        {
            ["waiting"] = waiting, ["active_counters"] = active, ["total_counters"] = d.Counters.Count,
            ["avg_service_minutes"] = Math.Round(avg, 1), ["congestion_percent"] = pct, ["status"] = label, ["is_open_now"] = open,
        };
    }

    [HttpGet("departments")]
    public async Task<IActionResult> Departments(string? q)
    {
        var qn = q == null ? null : ArabicText.Norm(q);
        var outp = new List<object>();
        foreach (var d in db.Departments.Where(x => x.IsActive).OrderBy(x => x.Id).ToList())
        {
            var svcs = new List<Dictionary<string, object?>>();
            foreach (var s in d.Services.Where(x => x.IsActive).OrderBy(x => x.Id))
                if (qn == null || ArabicText.Norm($"{s.Name} {s.Description} {d.Name}").Contains(qn)) svcs.Add(await ServiceView(s));
            if (qn != null && svcs.Count == 0) continue;
            var row = new Dictionary<string, object?>
            {
                ["id"] = d.Id, ["name"] = d.Name, ["location"] = d.Location, ["directions"] = d.Directions ?? new(),
                ["categories"] = svcs.Select(s => (string)s["category"]!).Where(c => c != "").Distinct().OrderBy(c => c).ToList(),
                ["hours"] = d.Hours.Select(h => new { weekday = h.Weekday, opens = h.Opens.ToString("HH:mm"), closes = h.Closes.ToString("HH:mm") }),
            };
            foreach (var kv in LiveInfo(d)) row[kv.Key] = kv.Value;
            row["services"] = svcs;
            outp.Add(row);
        }
        return Ok(outp);
    }

    /// <summary>«15 شباكًا متاح الآن — متوسط الإنجاز العام».</summary>
    [HttpGet("summary")]
    public async Task<IActionResult> Summary()
    {
        var depts = db.Departments.Where(d => d.IsActive).ToList();
        var infos = depts.Select(LiveInfo).ToList();
        var waits = new List<double>();
        foreach (var s in depts.SelectMany(d => d.Services.Where(x => x.IsActive)))
            waits.Add((double)(await ServiceView(s))["estimated_minutes"]!);
        return Ok(new
        {
            open_counters = infos.Sum(i => (int)i["active_counters"]!), waiting = infos.Sum(i => (int)i["waiting"]!),
            avg_wait_minutes = waits.Count == 0 ? 0 : Math.Round(waits.Average(), 1),
        });
    }

    [HttpGet("departments/{id:int}/live")]
    public async Task<IActionResult> DepartmentLive(int id)
    {
        var d = Found(db.Departments.Find(id), "القسم غير موجود");
        var info = LiveInfo(d);
        var fc = await Forecast(db, ai, d.Id, 8, 1);
        var nowH = Clock.LocalNow.Hour;
        var later = fc?["days"]?[0]?["hours"]?.AsArray().Where(h => h!["hour"]!.GetValue<int>() > nowH).ToList();
        info["best_hour_today"] = later is { Count: > 0 } ? later.MinBy(h => h!["expected_tickets"]!.GetValue<double>())!["hour"]!.GetValue<int>() : null;
        info["location"] = d.Location; info["directions"] = d.Directions ?? new();
        return Ok(info);
    }

    /// <summary>AI-2: نجهز أوقات الحجز السابقة (بلا بيانات شخصية) ونرسلها لخدمة Python.</summary>
    public static async Task<System.Text.Json.Nodes.JsonNode?> Forecast(AppDbContext db, IAiClient ai, int deptId, int weeks, int daysAhead)
    {
        var today = Clock.Today;
        var since = today.AddDays(-7 * weeks);
        var ts = db.Tickets.Where(t => t.Service.DepartmentId == deptId && t.Day >= since && t.Day < today && t.Status != TicketStatus.Cancelled).ToList();
        var avgs = db.Services.Where(s => s.DepartmentId == deptId).Select(s => s.AvgMinutes).ToList();
        var res = await ai.Forecast(new
        {
            arrivals_local = ts.Select(t => Clock.ToLocal(t.CreatedAt).ToString("yyyy-MM-ddTHH:mm:ss")),
            durations_min = ts.Where(t => t.FinishedAt != null && t.ServingAt != null).Select(t => (t.FinishedAt!.Value - t.ServingAt!.Value).TotalMinutes),
            fallback_avg_minutes = avgs.Count > 0 ? avgs.Average() : 5, today = today.ToString("yyyy-MM-dd"),
            holidays = db.Holidays.Where(h => h.Day >= today).Select(h => h.Day).ToList().Select(d => d.ToString("yyyy-MM-dd")),
            weeks, days_ahead = daysAhead,
        });
        if (res is System.Text.Json.Nodes.JsonObject o) o["department_id"] = deptId;
        return res;
    }

    [HttpGet("services/{id:int}")]
    public async Task<IActionResult> GetService(int id)
    {
        var s = Found(db.Services.Find(id), "الخدمة غير موجودة");
        var v = await ServiceView(s);
        v["department"] = s.Department.Name; v["location"] = s.Department.Location; v["is_open_now"] = queue.DepartmentOpen(s.Department);
        return Ok(v);
    }

    /// <summary>«الشبابيك المتاحة لهذه المعاملة» + التوجيه الذكي لأسرع شباك.</summary>
    [HttpGet("services/{id:int}/counters")]
    public IActionResult ServiceCounters(int id) => Ok(queue.CountersForService(Found(db.Services.Find(id), "الخدمة غير موجودة")));

    [HttpGet("services/{id:int}/days")]
    public IActionResult Days(int id, int days = 7)
    {
        var s = Found(db.Services.Find(id), "الخدمة غير موجودة");
        days = Math.Clamp(days, 1, 14);
        return Ok(Enumerable.Range(0, days).Select(i => Clock.Today.AddDays(i)).Select(d => new
        {
            date = d.ToString("yyyy-MM-dd"), weekday = WeekdaysAr[Clock.Weekday(d)], available_slots = queue.Slots(s, d).Count(x => x.Available),
        }));
    }

    [HttpGet("services/{id:int}/slots")]
    public IActionResult ServiceSlots(int id, DateOnly? date) =>
        Ok(queue.Slots(Found(db.Services.Find(id), "الخدمة غير موجودة"), date ?? Clock.Today));

    /// <summary>«شروط قبول الطلب» مع التحقق الرقمي التلقائي.</summary>
    [HttpGet("services/{id:int}/eligibility"), Authorize(Roles = Roles.Student)]
    public IActionResult Eligibility(int id) =>
        Ok(QueueService.CheckEligibility(Me.Student!, Found(db.Services.Find(id), "الخدمة غير موجودة")));
}
