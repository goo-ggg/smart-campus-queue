using Microsoft.Extensions.Options;
using Scq.Api.Data;
using Scq.Api.Dtos;
using Scq.Api.Services;

namespace Scq.Api.Controllers;

/// <summary>تحويل الكيانات لشكل الرد (نفس حقول نسخة Python).</summary>
public class Views(AppDbContext db, QueueService queue, IOptions<ScqOptions> opt)
{
    public static List<string> MissingDocs(ServiceRequest r)
    {
        var uploaded = r.Documents.Where(d => d.Status != DocStatus.Rejected).Select(d => d.RequiredDocumentId).ToHashSet();
        return r.Service.RequiredDocuments.Where(rd => rd.IsMandatory && !uploaded.Contains(rd.Id)).Select(rd => rd.Name).ToList();
    }

    public async Task<TicketOut> Ticket(Ticket t, bool owner = false, bool staff = false)
    {
        var counter = t.Counter ?? t.PreferredCounter;
        var o = staff ? new StaffTicketOut() : new TicketOut();
        o.Id = t.Id; o.Ref = t.Ref; o.Number = t.Number; o.Status = Json.Snake(t.Status); o.ServiceId = t.ServiceId;
        o.ServiceName = t.Service.Name; o.DepartmentId = t.Service.DepartmentId; o.CounterName = counter?.Name; o.Priority = t.Priority;
        o.ScheduledFor = t.ScheduledFor; o.Arrived = t.ArrivedAt != null;
        o.ValidUntil = QueueService.ClosingTime(t.Service.Department, t.Day).ToString("HH:mm");
        o.CreatedAt = t.CreatedAt; o.CalledAt = t.CalledAt; o.ServingAt = t.ServingAt; o.FinishedAt = t.FinishedAt;
        if (t.Status == TicketStatus.Waiting)
        {
            var pos = queue.Position(t);
            var est = await queue.EstimateWait(t.Service, pos, t.PreferredCounterId != null);
            o.Position = pos; o.EstimatedMinutes = est.Minutes; o.EstimatedRange = est.Range;
        }
        if (owner)
        {
            o.QrToken = t.QrToken;
            o.CanRate = t.Status == TicketStatus.Done && !db.Ratings.Any(r => r.TicketId == t.Id);
        }
        if (o is StaffTicketOut s)
        {
            var st = t.Student; var req = t.Request;
            s.StudentName = st.FullName; s.StudentCode = st.Code; s.AcademicYear = st.AcademicYear; s.EnrollmentStatus = st.EnrollmentStatus;
            s.Division = st.Division; s.CallCount = t.CallCount;
            s.GraceDeadline = t.Status == TicketStatus.Called && t.CalledAt.HasValue ? t.CalledAt.Value.AddMinutes(opt.Value.GraceMinutes) : null;
            s.RequestId = req?.Id; s.DocsCount = req?.Documents.Count ?? 0; s.DocsComplete = req == null ? null : MissingDocs(req).Count == 0;
            s.PaymentStatus = req?.PaymentStatus ?? (t.Service.Fee == 0 ? "not_required" : null);
            s.Transferred = db.TicketEvents.Any(e => e.TicketId == t.Id && e.Action == "transferred");
        }
        return o;
    }

    public CounterOut Counter(Counter c)
    {
        var cur = queue.CurrentOf(c);
        return new(c.Id, c.DepartmentId, c.Name, c.IsOpen, c.IsPaused, c.DailyTarget, c.Operator?.FullName,
            c.Services.Select(s => s.Id).ToList(), cur?.Number, queue.CallableFor(c).Count);
    }

    public RequestOut Request(ServiceRequest r, bool staff = false)
    {
        var t = db.Tickets.Where(x => x.RequestId == r.Id).OrderByDescending(x => x.Id).FirstOrDefault();
        object? ticket = t == null ? null : new { id = t.Id, number = t.Number, status = Json.Snake(t.Status),
            position = t.Status == TicketStatus.Waiting ? queue.Position(t) : (int?)null };
        return new(r.Id, r.ServiceId, r.Service.Name, Json.Snake(r.Status), r.Note, r.StaffNote, r.CreatedAt, r.UpdatedAt,
            r.Documents.OrderBy(d => d.Id).Select(DocumentOut.From).ToList(), MissingDocs(r), r.Service.Fee, r.PaymentStatus, r.PaymentRef, ticket,
            staff ? r.Student.FullName : null, staff ? r.Student.Code : null, staff ? r.Student.AcademicYear : null,
            r.Fields ?? new(), PendingSteps(r));
    }

    /// <summary>ما يراجعه الموظف غير المستندات الإلزامية: اعتمادات إلكترونية ومستندات مشروطة لم تُرفع.</summary>
    public static List<string> PendingSteps(ServiceRequest r)
    {
        var uploaded = r.Documents.Where(d => d.Status != DocStatus.Rejected).Select(d => d.RequiredDocumentId).ToHashSet();
        var steps = new List<string>();
        foreach (var rd in r.Service.RequiredDocuments.OrderBy(x => x.Id))
        {
            if (rd.Method == DocRules.Approval) steps.Add($"اعتماد: {rd.Name}");
            else if (rd.Method == DocRules.Upload && rd.Requirement == DocRules.Conditional && !uploaded.Contains(rd.Id))
                steps.Add($"مشروط: {rd.Name}" + (rd.Note != "" ? $" ({rd.Note})" : ""));
        }
        return steps;
    }
}
