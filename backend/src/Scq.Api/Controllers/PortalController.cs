using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Scq.Api.Data;
using Scq.Api.Dtos;
using Scq.Api.Services;

namespace Scq.Api.Controllers;

/// <summary>الملف الشخصي + صندوق الشكاوى والمقترحات + الدعم الفني + لوحة اليوم.</summary>
public class PortalController(AppDbContext db, StatsService stats, Audit audit, IAiClient ai, IOptions<ScqOptions> opt) : ApiController
{
    static readonly Dictionary<string, bool> StudentPrefs = new() { ["near_turn"] = true, ["email"] = true };
    static readonly Dictionary<string, bool> StaffPrefs = new()
    {
        ["sound_on_call"] = true, ["transfer_alert"] = true, ["peak_alert"] = true, ["daily_report_email"] = false, ["email"] = true,
    };

    static Dictionary<string, bool> Prefs(User u)
    {
        var p = new Dictionary<string, bool>(u.Role == Role.Student ? StudentPrefs : StaffPrefs);
        foreach (var (k, v) in u.Prefs ?? new()) p[k] = v;
        return p;
    }

    Counter? OpenCounterOf(User u) => db.Counters.FirstOrDefault(c => c.OperatorId == u.Id && c.IsOpen);

    // ------------------------------------------------------------ الملف الشخصي
    Dictionary<string, object?> Profile(User u)
    {
        var p = new Dictionary<string, object?>
        {
            ["id"] = u.Id, ["role"] = Json.Snake(u.Role), ["full_name"] = u.FullName, ["email"] = u.Email, ["phone"] = u.Phone,
            ["prefs"] = Prefs(u), ["college"] = opt.Value.CollegeName,
        };
        if (u.Student is { } s)
        {
            p["national_id_masked"] = "••••••••••" + s.NidLast4;
            p["birth_date"] = s.BirthDate?.ToString("yyyy-MM-dd"); p["governorate"] = s.Governorate; p["division"] = s.Division;
            p["academic_year"] = s.AcademicYear; p["code"] = s.Code; p["advisor"] = s.Advisor; p["enrollment_status"] = s.EnrollmentStatus;
            return p;
        }
        var sf = u.StaffProfile;
        var c = OpenCounterOf(u);
        p["job_code"] = sf?.JobCode; p["job_title"] = sf?.JobTitle; p["department"] = sf?.Department?.Name;
        p["current_counter"] = c == null ? null : new { id = c.Id, name = c.Name };
        return p;
    }

    [HttpGet("profile"), Authorize]
    public object GetProfile() => Profile(Me);

    [HttpPatch("profile"), Authorize]
    public object UpdateProfile(ProfileUpdateIn b)
    {
        if (b.Email != null)
        {
            var email = Norm.Email(b.Email);
            var other = email == null ? null : db.Users.FirstOrDefault(x => x.Email == email);
            if (other != null && other.Id != Me.Id) throw new AppError(409, "البريد مستخدم");
            Me.Email = email;
        }
        if (b.Phone != null) Me.Phone = b.Phone.Trim() == "" ? null : b.Phone.Trim();
        if (b.Division != null)
        {
            if (Me.Student == null) throw new AppError(422, "القسم الأكاديمي للطلاب فقط");
            Me.Student.Division = b.Division.Trim();
        }
        if (b.Prefs is { Count: > 0 })
        {
            var p = new Dictionary<string, bool>(Me.Prefs ?? new());
            foreach (var (k, v) in b.Prefs) p[k] = v;
            Me.Prefs = p;   // كائن جديد علشان EF يلاحظ التغيير
        }
        db.SaveChanges();
        return Profile(Me);
    }

    // ------------------------------------------------------------ الشكاوى والمقترحات
    [HttpPost("feedback"), Authorize]
    public async Task<IActionResult> SendFeedback(FeedbackIn b)
    {
        if (b.DepartmentId.HasValue) Found(db.Departments.Find(b.DepartmentId.Value), "القسم غير موجود");
        var a = await ai.Sentiment(b.Details, null);   // AI-5
        var f = new Feedback
        {
            UserId = Me.Id, Kind = b.Kind, DepartmentId = b.DepartmentId, Details = b.Details.Trim(),
            Sentiment = a?["label"]?.GetValue<string>(), Topics = a?["topics"]?.AsArray().Select(x => x!.GetValue<string>()).ToList() ?? new(),
        };
        db.Feedback.Add(f);
        db.SaveChanges();
        return StatusCode(201, new { id = f.Id, detail = "شكرًا، سيتم فحص رسالتك من إدارة الجودة" });
    }

    [HttpGet("feedback"), Authorize(Roles = Roles.Managers)]
    public object ListFeedback(string? kind, string? status, int? department_id, int limit = 50)
    {
        var q = db.Feedback.AsQueryable();
        if (!string.IsNullOrEmpty(kind)) q = q.Where(f => f.Kind == kind);
        if (!string.IsNullOrEmpty(status)) q = q.Where(f => f.Status == status);
        if (department_id.HasValue) q = q.Where(f => f.DepartmentId == department_id);
        return q.OrderByDescending(f => f.Id).Take(Math.Clamp(limit, 1, 200)).ToList().Select(f => new
        {
            id = f.Id, kind = f.Kind, department_id = f.DepartmentId, details = f.Details, sentiment = f.Sentiment,
            topics = f.Topics, status = f.Status, created_at = f.CreatedAt,
        });
    }

    [HttpPatch("feedback/{id:int}"), Authorize(Roles = Roles.Managers)]
    public object UpdateFeedback(int id, [FromQuery] string status)
    {
        if (status is not ("new" or "reviewed" or "closed")) throw new AppError(422, "الحالة: new أو reviewed أو closed");
        var f = Found(db.Feedback.Find(id));
        f.Status = status;
        audit.Log(Me, $"feedback_{status}", "feedback", f.Id);
        db.SaveChanges();
        return new { id = f.Id, status = f.Status };
    }

    // ------------------------------------------------------------ الدعم الفني
    [HttpPost("support/tickets"), Authorize(Roles = Roles.AnyStaff)]
    public IActionResult OpenSupport(SupportIn b)
    {
        var cid = b.CounterId;
        if (cid == null) cid = OpenCounterOf(Me)?.Id;   // «يتم التعرف على الشباك تلقائيًا»
        else Found(db.Counters.Find(cid.Value), "الشباك غير موجود");
        var t = new SupportTicket { UserId = Me.Id, CounterId = cid, Category = b.Category, Priority = b.Priority, Description = b.Description.Trim() };
        db.SupportTickets.Add(t);
        db.SaveChanges();
        return StatusCode(201, new { id = t.Id, counter_id = cid, status = t.Status });
    }

    [HttpGet("support/tickets"), Authorize(Roles = Roles.AnyStaff)]
    public object ListSupport()
    {
        var q = db.SupportTickets.AsQueryable();
        if (Me.Role != Role.Admin) q = q.Where(t => t.UserId == Me.Id);
        return q.OrderByDescending(t => t.Id).ToList().Select(t => new
        {
            id = t.Id, counter_id = t.CounterId, category = t.Category, priority = t.Priority, description = t.Description,
            status = t.Status, created_at = t.CreatedAt,
        });
    }

    [HttpPatch("support/tickets/{id:int}"), Authorize(Roles = Roles.Admin)]
    public object UpdateSupport(int id, [FromQuery] string status)
    {
        if (status is not ("open" or "in_progress" or "resolved")) throw new AppError(422, "الحالة: open أو in_progress أو resolved");
        var t = Found(db.SupportTickets.Find(id));
        t.Status = status;
        db.SaveChanges();
        return new { id = t.Id, status = t.Status };
    }

    // ------------------------------------------------------------ لوحة اليوم
    (Counter?, int?, string) Scope(int? counterId, int? departmentId)
    {
        if (counterId.HasValue)
        {
            var c = Found(db.Counters.Find(counterId.Value), "الشباك غير موجود");
            if (!QueueService.CanUseDepartment(Me, c.DepartmentId)) throw new AppError(403, "هذا الشباك يتبع قسمًا آخر");
            return (c, null, c.Name);
        }
        if (!Roles.IsManager(Me.Role))
        {
            var c = OpenCounterOf(Me);
            return c != null ? (c, null, c.Name) : (null, Me.DepartmentId, "القسم");
        }
        return (null, departmentId, departmentId.HasValue ? "القسم" : "كل الأقسام");
    }

    /// <summary>«إحصائية سريعة للأداء اليومي» و«أداء الشباك ومؤشرات الكفاءة».</summary>
    [HttpGet("stats/today"), Authorize(Roles = Roles.AnyStaff)]
    public async Task<object> Today(int? counter_id, int? department_id)
    {
        var (c, dept, _) = Scope(counter_id, department_id);
        return await stats.Today(c, dept);
    }

    /// <summary>«تصدير ملخص اليوم (PDF)» بالعربي.</summary>
    [HttpGet("stats/today/export.pdf"), Authorize(Roles = Roles.AnyStaff)]
    public async Task<IActionResult> TodayPdf(int? counter_id, int? department_id)
    {
        var (c, dept, name) = Scope(counter_id, department_id);
        var d = await stats.Today(c, dept);
        if (!System.IO.File.Exists(opt.Value.PdfFont)) throw new AppError(503, "خط PDF العربي غير مثبّت على السيرفر (fonts-dejavu-core)");
        return File(stats.TodayPdf(d, $"ملخص الأداء اليومي — {name}"), "application/pdf", $"scq-day-{d.Date}.pdf");
    }
}
