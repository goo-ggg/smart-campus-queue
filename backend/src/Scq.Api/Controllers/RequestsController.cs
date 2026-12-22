using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Scq.Api.Data;
using Scq.Api.Dtos;
using Scq.Api.Services;
using R = Scq.Api.Data.RequestStatus;

namespace Scq.Api.Controllers;

/// <summary>المرحلة 6: الطلبات، رفع المستندات (مع الفحص والقراءة الآلية)، المراجعة، السداد، التدقيق الاستباقي.</summary>
public class RequestsController(AppDbContext db, QueueService queue, Views views, Notifier notify, Dispatcher dispatcher, Audit audit,
    DocumentInspector inspector, IOptions<ScqOptions> opt) : ApiController
{
    static readonly Dictionary<R, R[]> Transitions = new()
    {
        [R.Submitted] = new[] { R.UnderReview, R.NeedsChanges, R.Rejected },
        [R.UnderReview] = new[] { R.NeedsChanges, R.Ready, R.Rejected },
        [R.NeedsChanges] = new[] { R.UnderReview, R.Rejected },
        [R.Ready] = new[] { R.Delivered },
        [R.Delivered] = Array.Empty<R>(),
        [R.Rejected] = Array.Empty<R>(),
    };
    static readonly Dictionary<R, string> StatusAr = new()
    {
        [R.Submitted] = "تم التقديم", [R.UnderReview] = "قيد المراجعة", [R.NeedsChanges] = "مطلوب تعديل",
        [R.Ready] = "جاهز للاستلام", [R.Delivered] = "تم الاستلام", [R.Rejected] = "مرفوض",
    };
    /// <summary>نوع الملف من محتواه الحقيقي (أول بايتات) لا من اسمه.</summary>
    internal static (string type, string ext)? Sniff(byte[] d) =>
        d.Length >= 4 && d[0] == '%' && d[1] == 'P' && d[2] == 'D' && d[3] == 'F' ? ("application/pdf", ".pdf")
        : d.Length >= 4 && d[0] == 0x89 && d[1] == 'P' && d[2] == 'N' && d[3] == 'G' ? ("image/png", ".png")
        : d.Length >= 3 && d[0] == 0xFF && d[1] == 0xD8 && d[2] == 0xFF ? ("image/jpeg", ".jpg") : null;

    ServiceRequest Access(int id)
    {
        var r = Found(db.ServiceRequests.Find(id), "الطلب غير موجود");
        if (Roles.IsStaff(Me.Role))
        {
            if (!QueueService.CanUseDepartment(Me, r.Service.DepartmentId)) throw new AppError(403, "الطلب يتبع قسمًا آخر");
        }
        else if (r.StudentId != Me.StudentId) throw new AppError(404, "الطلب غير موجود");
        return r;
    }

    static R ParseStatus(string s) => Enum.TryParse<R>(s.Replace("_", ""), true, out var v) ? v : throw new AppError(422, "حالة غير صالحة");

    [HttpPost("requests"), Authorize(Roles = Roles.Student)]
    public IActionResult Create(RequestIn b)
    {
        var s = Found(db.Services.Find(b.ServiceId), "الخدمة غير موجودة");
        if (!s.IsActive) throw new AppError(409, "الخدمة غير متاحة");
        QueueService.RequireEligible(Me.Student!, s);
        // البيانات المطلوبة «داخل الطلب» (مثل الجهة الموجهة إليها الشهادة): الإلزامي منها لازم يتكتب
        var fields = new Dictionary<string, string>();
        foreach (var rd in s.RequiredDocuments.Where(d => d.Method == DocRules.Data).OrderBy(d => d.Id))
        {
            var v = b.Fields != null && b.Fields.TryGetValue(rd.Name, out var x) ? x.Trim() : "";
            if (v.Length > 500) throw new AppError(422, $"«{rd.Name}» طويل جدًا");
            if (v == "" && rd.Requirement == DocRules.Mandatory) throw new AppError(422, $"اكتب: {rd.Name}");
            if (v != "") fields[rd.Name] = v;
        }
        var r = new ServiceRequest { StudentId = Me.StudentId!.Value, Student = Me.Student!, ServiceId = s.Id, Service = s,
            Note = b.Note.Trim(), Fields = fields, PaymentStatus = s.Fee > 0 ? "unpaid" : "not_required" };
        db.ServiceRequests.Add(r);
        db.SaveChanges();
        return StatusCode(201, views.Request(r));
    }

    [HttpGet("requests/mine"), Authorize(Roles = Roles.Student)]
    public IEnumerable<RequestOut> Mine() =>
        db.ServiceRequests.Where(r => r.StudentId == Me.StudentId).OrderByDescending(r => r.Id).ToList().Select(r => views.Request(r));

    [HttpGet("requests/{id:int}"), Authorize]
    public RequestOut GetOne(int id) => views.Request(Access(id), staff: Roles.IsStaff(Me.Role));

    [HttpPost("requests/{id:int}/documents"), Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> Upload(int id, IFormFile file, [FromForm] int? required_document_id)
    {
        var r = Access(id);
        if (r.Status is not (R.Submitted or R.NeedsChanges)) throw new AppError(409, "لا يمكن رفع مستندات في هذه المرحلة");
        RequiredDocument? rd = null;
        if (required_document_id.HasValue)
        {
            rd = db.RequiredDocuments.Find(required_document_id.Value);
            if (rd == null || rd.ServiceId != r.ServiceId) throw new AppError(422, "المستند المطلوب لا يخص هذه الخدمة");
            if (rd.Method != DocRules.Upload) throw new AppError(422, rd.Method == DocRules.System ? "هذا المستند يصدره النظام، لا يُرفع" : "هذا البند لا يُرفع كملف");
        }
        var limit = opt.Value.MaxUploadMb * 1024L * 1024;
        if (file.Length > limit) throw new AppError(413, $"الحد الأقصى {opt.Value.MaxUploadMb}MB");
        using var ms = new MemoryStream();
        await file.CopyToAsync(ms);
        var data = ms.ToArray();
        var kind = Sniff(data) ?? throw new AppError(415, "الأنواع المسموحة: PDF أو PNG أو JPG");
        Directory.CreateDirectory(opt.Value.UploadDir);
        var stored = Guid.NewGuid().ToString("N") + kind.ext;   // اسم عشوائي لا اسم المستخدم
        await System.IO.File.WriteAllBytesAsync(Path.Combine(opt.Value.UploadDir, stored), data);
        var quality = await inspector.Inspect(data, kind.type, rd?.Name, r.Student, r.Service.Fee);
        var d = new Document { RequestId = r.Id, RequiredDocumentId = rd?.Id, OriginalName = Path.GetFileName(file.FileName ?? "file")[..Math.Min(200, Path.GetFileName(file.FileName ?? "file").Length)],
            StoredName = stored, ContentType = kind.type, Size = data.Length, QualityJson = quality.ToJsonString() };
        db.Documents.Add(d);
        if (r.Status == R.NeedsChanges) r.Status = R.Submitted;
        r.UpdatedAt = Clock.UtcNow;
        db.SaveChanges();
        return StatusCode(201, DocumentOut.From(d));
    }

    /// <summary>إعادة القراءة الآلية لمستند (مثلًا بعد تحديث الموديل).</summary>
    [HttpPost("documents/{id:int}/ocr"), Authorize(Roles = Roles.AnyStaff)]
    public async Task<DocumentOut> RerunOcr(int id)
    {
        var d = Found(db.Documents.Find(id), "المستند غير موجود");
        var r = Access(d.RequestId);
        var data = await System.IO.File.ReadAllBytesAsync(Path.Combine(opt.Value.UploadDir, d.StoredName));
        var rd = d.RequiredDocumentId.HasValue ? db.RequiredDocuments.Find(d.RequiredDocumentId.Value) : null;
        d.QualityJson = (await inspector.Inspect(data, d.ContentType, rd?.Name, r.Student, r.Service.Fee)).ToJsonString();
        db.SaveChanges();
        return DocumentOut.From(d);
    }

    [HttpGet("documents/{id:int}/file"), Authorize]
    public IActionResult Download(int id)
    {
        var d = Found(db.Documents.Find(id), "المستند غير موجود");
        Access(d.RequestId);
        var path = Path.Combine(opt.Value.UploadDir, d.StoredName);
        if (!System.IO.File.Exists(path)) throw new AppError(404, "الملف غير موجود");
        return PhysicalFile(Path.GetFullPath(path), d.ContentType, d.OriginalName);
    }

    // ------------------------------------------------------------ الموظف
    IQueryable<ServiceRequest> Scope(int? departmentId)
    {
        var dept = Roles.IsManager(Me.Role) ? departmentId : Me.DepartmentId;
        var q = db.ServiceRequests.AsQueryable();
        return dept.HasValue ? q.Where(r => r.Service.DepartmentId == dept) : q;
    }

    /// <summary>بطاقات «فحص وتدقيق الطلبات»: الوارد اليوم، المكتملة، قيد المراجعة، بانتظار استيفاء.</summary>
    [HttpGet("requests/summary"), Authorize(Roles = Roles.AnyStaff)]
    public IActionResult Summary(int? department_id)
    {
        var startUtc = Clock.ToUtc(Clock.Today, TimeOnly.MinValue);
        var rs = Scope(department_id).ToList();
        return Ok(new
        {
            today_incoming = rs.Count(r => r.CreatedAt >= startUtc),
            complete = rs.Count(r => r.Status is R.Ready or R.Delivered),
            under_review = rs.Count(r => r.Status is R.Submitted or R.UnderReview && Views.MissingDocs(r).Count == 0),
            needs_completion = rs.Count(r => r.Status == R.NeedsChanges || (r.Status is R.Submitted or R.UnderReview && Views.MissingDocs(r).Count > 0)),
        });
    }

    /// <summary>«التدقيق الاستباقي الذكي»: يفحص أوراق أول N تذاكر قبل وصولهم للشباك.</summary>
    [HttpGet("requests/upcoming"), Authorize(Roles = Roles.AnyStaff)]
    public async Task<IActionResult> Upcoming(int counter_id, int n = 3)
    {
        var c = Found(db.Counters.Find(counter_id), "الشباك غير موجود");
        if (!QueueService.CanUseDepartment(Me, c.DepartmentId)) throw new AppError(403, "هذا الشباك يتبع قسمًا آخر");
        var outp = new List<object>();
        var i = 0;
        foreach (var t in queue.CallableFor(c).Take(Math.Clamp(n, 1, 10)))
        {
            var r = t.Request;
            var issues = new List<string>();
            if (r == null) issues.Add("لا توجد مستندات مرفوعة مسبقًا");
            else
            {
                issues.AddRange(Views.MissingDocs(r).Select(m => $"ناقص: {m}"));
                // ملاحظات الفحص الآلي للمستندات التي لم يراجعها الموظف بعد فقط (قرار الموظف هو الأعلى)
                foreach (var d in r.Documents.Where(d => d.Status == DocStatus.Pending && d.QualityJson != null))
                {
                    var q = JsonNode.Parse(d.QualityJson!)!;
                    var all = (q["issues"]?.AsArray() ?? new JsonArray()).Concat(q["ocr"]?["issues"]?.AsArray() ?? new JsonArray());
                    issues.AddRange(all.Select(x => $"{d.OriginalName}: {x!.GetValue<string>()}"));
                }
                if (r.PaymentStatus == "unpaid") issues.Add("الرسوم غير مسددة");
            }
            var est = await queue.EstimateWait(t.Service, i, t.PreferredCounterId != null);
            outp.Add(new { ticket = t.Number, ticket_id = t.Id, position = i, student_name = t.Student.FullName, request_id = r?.Id,
                expected_arrival_minutes = est.Minutes, ready = issues.Count == 0, issues });
            i++;
        }
        return Ok(outp);
    }

    [HttpGet("requests"), Authorize(Roles = Roles.AnyStaff)]
    public IEnumerable<RequestOut> List(string? status, int? department_id, string? q, int limit = 50, int offset = 0)
    {
        var query = Scope(department_id);
        List<ServiceRequest> rs;
        if (status == "missing")
            rs = query.OrderByDescending(r => r.Id).ToList().Where(r => r.Status == R.NeedsChanges || Views.MissingDocs(r).Count > 0).ToList();
        else
        {
            if (status != null) { var st = ParseStatus(status); query = query.Where(r => r.Status == st); }
            rs = query.OrderByDescending(r => r.Id).ToList();
        }
        if (!string.IsNullOrWhiteSpace(q))   // بحث بالاسم أو الكود أو رقم التذكرة
        {
            var qn = ArabicText.Norm(q);
            var nums = db.Tickets.Where(t => t.RequestId != null).ToList().Where(t => ArabicText.Norm(t.Number).Contains(qn)).Select(t => t.RequestId).ToHashSet();
            rs = rs.Where(r => ArabicText.Norm($"{r.Student.FullName} {r.Student.Code} {r.Service.Name}").Contains(qn) || nums.Contains(r.Id)).ToList();
        }
        return rs.Skip(offset).Take(Math.Min(limit, 200)).Select(r => views.Request(r, staff: true));
    }

    /// <summary>تأكيد السداد (إلكتروني برقم مرجعي أو نقدي عند الشباك). لا توجد بوابة دفع مدفوعة.</summary>
    [HttpPatch("requests/{id:int}/payment"), Authorize(Roles = Roles.AnyStaff)]
    public RequestOut SetPayment(int id, PaymentIn b)
    {
        var r = Access(id);
        r.PaymentStatus = b.Status; r.PaymentRef = string.IsNullOrWhiteSpace(b.Ref) ? null : b.Ref.Trim();
        audit.Log(Me, $"payment_{b.Status}", "request", r.Id, r.PaymentRef);
        db.SaveChanges();
        return views.Request(r, staff: true);
    }

    /// <summary>«اعتماد المستندات وتجهيز المعاملة».</summary>
    [HttpPost("requests/{id:int}/approve-documents"), Authorize(Roles = Roles.AnyStaff)]
    public async Task<RequestOut> ApproveAll(int id)
    {
        var r = Access(id);
        if (r.Status is not (R.Submitted or R.UnderReview)) throw new AppError(409, "الطلب ليس في مرحلة المراجعة");
        if (Views.MissingDocs(r).Count > 0) throw new AppError(409, "توجد مستندات إلزامية ناقصة");
        foreach (var d in r.Documents.Where(d => d.Status == DocStatus.Pending)) d.Status = DocStatus.Accepted;
        r.Status = R.Ready; r.UpdatedAt = Clock.UtcNow;
        notify.NotifyStudent(r.Student, "تحديث حالة طلبك", $"طلب «{r.Service.Name}»: {StatusAr[R.Ready]}.", "request");
        audit.Log(Me, "request_ready", "request", r.Id);
        await Commit(db, dispatcher);
        return views.Request(r, staff: true);
    }

    [HttpPatch("requests/{id:int}"), Authorize(Roles = Roles.AnyStaff)]
    public async Task<RequestOut> SetStatus(int id, RequestStatusIn b)
    {
        var r = Access(id);
        var nw = ParseStatus(b.Status);
        if (!Transitions[r.Status].Contains(nw)) throw new AppError(409, $"لا يمكن الانتقال من «{StatusAr[r.Status]}» إلى «{StatusAr[nw]}»");
        if (nw == R.Ready && Views.MissingDocs(r).Count > 0) throw new AppError(409, "توجد مستندات إلزامية ناقصة");
        r.Status = nw; r.StaffNote = b.StaffNote.Trim(); r.UpdatedAt = Clock.UtcNow;
        var msg = $"طلب «{r.Service.Name}»: {StatusAr[nw]}." + (r.StaffNote != "" ? $" ملاحظة: {r.StaffNote}" : "");
        notify.NotifyStudent(r.Student, "تحديث حالة طلبك", msg, "request");
        audit.Log(Me, $"request_{Json.Snake(nw)}", "request", r.Id);
        await Commit(db, dispatcher);
        return views.Request(r, staff: true);
    }

    [HttpPatch("documents/{id:int}"), Authorize(Roles = Roles.AnyStaff)]
    public async Task<DocumentOut> Review(int id, DocReviewIn b)
    {
        var d = Found(db.Documents.Find(id), "المستند غير موجود");
        var r = Access(d.RequestId);
        if (b.Status is not ("accepted" or "rejected")) throw new AppError(422, "الحالة: accepted أو rejected");
        if (b.Status == "rejected" && string.IsNullOrWhiteSpace(b.Reason)) throw new AppError(422, "اكتب سبب الرفض");
        d.Status = b.Status == "accepted" ? DocStatus.Accepted : DocStatus.Rejected;
        d.Reason = string.IsNullOrWhiteSpace(b.Reason) ? null : b.Reason.Trim();
        if (d.Status == DocStatus.Rejected)
        {
            r.Status = R.NeedsChanges;
            notify.NotifyStudent(r.Student, "مستند مرفوض", $"المستند «{d.OriginalName}» مرفوض: {d.Reason}. ارفع نسخة جديدة.", "document");
        }
        audit.Log(Me, $"document_{b.Status}", "document", d.Id);
        await Commit(db, dispatcher);
        return DocumentOut.From(d);
    }
}
