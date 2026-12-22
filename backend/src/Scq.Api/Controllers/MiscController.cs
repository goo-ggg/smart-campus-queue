using System.Text.Json.Nodes;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scq.Api.Cli;
using Scq.Api.Data;
using Scq.Api.Dtos;
using Scq.Api.Services;

namespace Scq.Api.Controllers;

/// <summary>المرحلة 7: الإشعارات. المرحلة 8: التقارير. المرحلة 9: واجهات الذكاء الاصطناعي (تنادي خدمة Python).</summary>
public class MiscController(AppDbContext db, QueueService queue, StatsService stats, IAiClient ai) : ApiController
{
    // ------------------------------------------------------------ الإشعارات
    [HttpGet("notifications"), Authorize]
    public IEnumerable<NotificationOut> Notifications(bool unread = false, int limit = 30)
    {
        var q = db.Notifications.Where(n => n.UserId == Me.Id);
        if (unread) q = q.Where(n => !n.IsRead);
        return q.OrderByDescending(n => n.Id).Take(Math.Clamp(limit, 1, 100)).ToList()
            .Select(n => new NotificationOut(n.Id, n.Kind, n.Title, n.Body, n.IsRead, n.CreatedAt));
    }

    [HttpPost("notifications/{id:int}/read"), Authorize]
    public IActionResult ReadOne(int id)
    {
        var n = db.Notifications.FirstOrDefault(x => x.Id == id && x.UserId == Me.Id);
        if (n != null) { n.IsRead = true; db.SaveChanges(); }
        return NoContent();
    }

    // ------------------------------------------------------------ إشعارات الموبايل (Web Push)
    [HttpGet("push/key"), AllowAnonymous]
    public object PushKey([Microsoft.AspNetCore.Mvc.FromServices] Microsoft.Extensions.Options.IOptions<ScqOptions> opt) =>
        new { public_key = opt.Value.VapidPublicKey, enabled = !string.IsNullOrEmpty(opt.Value.VapidPrivateKey) };

    [HttpPost("push/subscribe"), Authorize]
    public IActionResult PushSubscribe(PushSubscribeIn b)
    {
        var s = db.PushSubscriptions.FirstOrDefault(x => x.Endpoint == b.Endpoint) ?? db.PushSubscriptions.Add(new PushSubscription { Endpoint = b.Endpoint }).Entity;
        s.UserId = Me.Id; s.P256dh = b.Keys.P256dh; s.Auth = b.Keys.Auth;
        db.SaveChanges();
        return NoContent();
    }

    [HttpPost("push/unsubscribe"), Authorize]
    public IActionResult PushUnsubscribe(PushUnsubscribeIn b)
    {
        db.PushSubscriptions.RemoveRange(db.PushSubscriptions.Where(x => x.Endpoint == b.Endpoint && x.UserId == Me.Id));
        db.SaveChanges();
        return NoContent();
    }

    [HttpPost("notifications/read-all"), Authorize]
    public IActionResult ReadAll()
    {
        foreach (var n in db.Notifications.Where(x => x.UserId == Me.Id && !x.IsRead)) n.IsRead = true;
        db.SaveChanges();
        return NoContent();
    }

    // ------------------------------------------------------------ التقارير
    static (DateOnly, DateOnly) Range(DateOnly? from, DateOnly? to)
    {
        var t = to ?? Clock.Today;
        return (from ?? t.AddDays(-29), t);
    }

    [HttpGet("stats/overview"), Authorize(Roles = Roles.Managers)]
    public object Overview(DateOnly? date_from, DateOnly? date_to, int? department_id)
    {
        var (f, t) = Range(date_from, date_to);
        return stats.Overview(f, t, department_id);
    }

    [HttpGet("stats/staff"), Authorize(Roles = Roles.Managers)]
    public object StaffPerf(DateOnly? date_from, DateOnly? date_to, int? department_id)
    {
        var (f, t) = Range(date_from, date_to);
        return stats.StaffPerformance(f, t, department_id);
    }

    [HttpGet("stats/export.xlsx"), Authorize(Roles = Roles.Managers)]
    public IActionResult Export(DateOnly? date_from, DateOnly? date_to, int? department_id)
    {
        var (f, t) = Range(date_from, date_to);
        using var wb = new XLWorkbook();
        var ws = wb.AddWorksheet("التذاكر");
        ws.RightToLeft = true;
        string[] head = { "الرقم", "اليوم", "الخدمة", "الحالة", "المصدر", "وقت الحجز", "الانتظار (د)", "مدة الخدمة (د)", "الشباك" };
        for (var i = 0; i < head.Length; i++) ws.Cell(1, i + 1).Value = head[i];
        var row = 2;
        foreach (var tk in stats.TicketsIn(f, t, department_id))
        {
            var w = Clock.Minutes(tk.CreatedAt, tk.CalledAt);
            var s = Clock.Minutes(tk.ServingAt, tk.FinishedAt);
            ws.Cell(row, 1).Value = tk.Number;
            ws.Cell(row, 2).Value = tk.Day.ToString("yyyy-MM-dd");
            ws.Cell(row, 3).Value = tk.Service.Name;
            ws.Cell(row, 4).Value = Json.Snake(tk.Status);
            ws.Cell(row, 5).Value = tk.Source;
            ws.Cell(row, 6).Value = Clock.ToLocal(tk.CreatedAt).ToString("HH:mm");
            if (w != null) ws.Cell(row, 7).Value = Math.Round(w.Value, 1);
            if (s != null) ws.Cell(row, 8).Value = Math.Round(s.Value, 1);
            ws.Cell(row, 9).Value = tk.Counter?.Name;
            row++;
        }
        var ws2 = wb.AddWorksheet("أداء الموظفين");
        ws2.RightToLeft = true;
        string[] head2 = { "الموظف", "عدد الخدمات", "متوسط مدة الخدمة", "متوسط التقييم" };
        for (var i = 0; i < head2.Length; i++) ws2.Cell(1, i + 1).Value = head2[i];
        row = 2;
        foreach (var r in stats.StaffPerformance(f, t, department_id))
        {
            ws2.Cell(row, 1).Value = r.Name; ws2.Cell(row, 2).Value = r.Served;
            if (r.AvgServiceMinutes != null) ws2.Cell(row, 3).Value = r.AvgServiceMinutes.Value;
            if (r.AvgRating != null) ws2.Cell(row, 4).Value = r.AvgRating.Value;
            row++;
        }
        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return File(ms.ToArray(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", $"scq-report-{f:yyyy-MM-dd}-{t:yyyy-MM-dd}.xlsx");
    }

    // ------------------------------------------------------------ AI
    /// <summary>AI-1: الانتظار المتوقع لخدمة الآن.</summary>
    [HttpGet("ai/wait-estimate")]
    public async Task<object> WaitEstimate(int service_id)
    {
        var s = Found(db.Services.Find(service_id), "الخدمة غير موجودة");
        return await queue.EstimateWait(s, queue.QueueFor(new[] { s.Id }).Count);
    }

    /// <summary>AI-2: توقع الزحام وأوقات الذروة.</summary>
    [HttpGet("ai/forecast"), Authorize(Roles = Roles.Managers)]
    public async Task<IActionResult> Forecast(int department_id, int weeks = 8)
    {
        Found(db.Departments.Find(department_id), "القسم غير موجود");
        var r = await CatalogController.Forecast(db, ai, department_id, Math.Clamp(weeks, 1, 52), 7);
        return r == null ? StatusCode(503, new { detail = "خدمة الذكاء الاصطناعي غير متاحة حاليًا" }) : Ok(r);
    }

    /// <summary>AI-3: المساعد الذكي. نرسل كتالوج الخدمات والانتظار الحالي لخدمة Python.</summary>
    [HttpPost("ai/assistant")]
    public async Task<IActionResult> Ask(AssistantIn b)
    {
        var svcs = db.Services.Where(s => s.IsActive && s.Department.IsActive).ToList();
        var waits = new Dictionary<string, object>();
        foreach (var s in svcs)
        {
            var ahead = queue.QueueFor(new[] { s.Id }).Count;
            var est = await queue.EstimateWait(s, ahead);
            waits[s.Id.ToString()] = new { ahead, minutes = est.Minutes };
        }
        var r = await ai.Assistant(new
        {
            question = b.Question,
            services = svcs.Select(s => new
            {
                id = s.Id, name = s.Name, description = s.Description, department = s.Department.Name, avg_minutes = s.AvgMinutes,
                documents = s.RequiredDocuments.OrderBy(d => d.Id).Select(d => new { name = d.Name, is_mandatory = d.IsMandatory, requirement = d.Requirement, method = d.Method }),
            }),
            waits,
        });
        return r != null ? Ok(r) : Ok(new
        {
            answer = "المساعد الذكي غير متاح حاليًا. تقدر تتصفح الخدمات من صفحة الأقسام أو تسأل موظف شؤون الطلاب.",
            confidence = 0.0, matched = (object?)null, suggestions = Array.Empty<string>(),
        });
    }

    [HttpPost("ai/wait-model/train"), Authorize(Roles = Roles.Admin)]
    public async Task<IActionResult> Train()
    {
        var r = await ai.TrainWait(Commands.TrainingRows(db));
        return r == null ? StatusCode(503, new { detail = "خدمة الذكاء الاصطناعي غير متاحة حاليًا" }) : Ok(r);
    }

    [HttpGet("ai/ratings-insights"), Authorize(Roles = Roles.Managers)]
    public object Insights(DateOnly? date_from, DateOnly? date_to, int? department_id)
    {
        var (f, t) = Range(date_from, date_to);
        return stats.RatingsInsights(f, t, department_id);
    }
}
