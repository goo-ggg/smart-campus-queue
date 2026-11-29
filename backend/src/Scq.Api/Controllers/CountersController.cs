using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scq.Api.Data;
using Scq.Api.Dtos;
using Scq.Api.Security;
using Scq.Api.Services;

namespace Scq.Api.Controllers;

/// <summary>المرحلة 6: لوحة الموظف — فتح الشباك، الإيقاف المؤقت، الاستدعاء، وقائمة الطابور بالفلاتر والبحث.</summary>
[Route("counters"), Authorize(Roles = Roles.AnyStaff)]
public class CountersController(AppDbContext db, QueueService queue, Views views, Dispatcher dispatcher, SecurityService sec) : ApiController
{
    static readonly string[] Filters = { "all", "called", "waiting", "priority", "absent" };

    [HttpGet]
    public IEnumerable<CounterOut> List(int? department_id)
    {
        var q = db.Counters.AsQueryable();
        if (!Roles.IsManager(Me.Role)) q = q.Where(c => c.DepartmentId == Me.DepartmentId);
        else if (department_id.HasValue) q = q.Where(c => c.DepartmentId == department_id);
        return q.OrderBy(c => c.Id).ToList().Select(views.Counter);
    }

    [HttpGet("mine")]
    public IActionResult Mine()
    {
        var c = db.Counters.FirstOrDefault(x => x.OperatorId == Me.Id && x.IsOpen);
        return c == null ? Content("null", "application/json") : Ok(views.Counter(c));
    }

    async Task<Counter> Run(int id, Action<Counter> act)
    {
        var c = Found(db.Counters.Find(id), "الشباك غير موجود");
        act(c);
        await Commit(db, dispatcher);
        return c;
    }

    [HttpPost("{id:int}/open")] public async Task<CounterOut> Open(int id) => views.Counter(await Run(id, c => queue.OpenCounter(c, Me)));
    [HttpPost("{id:int}/close")] public async Task<CounterOut> Close(int id) => views.Counter(await Run(id, c => queue.CloseCounter(c, Me)));
    /// <summary>«إيقاف مؤقت للشباك».</summary>
    [HttpPost("{id:int}/pause")] public async Task<CounterOut> Pause(int id) => views.Counter(await Run(id, c => queue.SetPaused(c, Me, true)));
    [HttpPost("{id:int}/resume")] public async Task<CounterOut> Resume(int id) => views.Counter(await Run(id, c => queue.SetPaused(c, Me, false)));

    [HttpPost("{id:int}/call-next")]
    public async Task<IActionResult> CallNext(int id)
    {
        Ticket? t = null;
        await Run(id, c => t = queue.CallNext(c, Me));
        return t == null ? Content("null", "application/json") : Ok(await views.Ticket(t, staff: true));
    }

    /// <summary>«نداء فوري» لتذكرة محددة.</summary>
    [HttpPost("{id:int}/call/{ticketId:int}")]
    public async Task<IActionResult> CallSpecific(int id, int ticketId)
    {
        Ticket? t = null;
        await Run(id, c => t = queue.CallTicket(c, Me, ticketId));
        return Ok(await views.Ticket(t!, staff: true));
    }

    /// <summary>«إدارة الطابور المباشر»: فلاتر + بحث بالاسم/الكود/الرقم القومي/التذكرة.</summary>
    [HttpGet("{id:int}/queue")]
    public async Task<IActionResult> Queue(int id, string filter = "all", string? q = null)
    {
        if (!Filters.Contains(filter)) throw new AppError(422, $"الفلتر: {string.Join(", ", Filters)}");
        var c = Found(db.Counters.Find(id), "الشباك غير موجود");
        if (!QueueService.CanUseDepartment(Me, c.DepartmentId)) throw new AppError(403, "هذا الشباك يتبع قسمًا آخر");
        var cur = queue.CurrentOf(c);
        var items = (cur != null ? new List<Ticket> { cur } : new()).Concat(queue.CallableFor(c)).ToList();
        var rows = new List<StaffTicketOut>();
        foreach (var t in items) rows.Add((StaffTicketOut)await views.Ticket(t, staff: true));
        rows = filter switch
        {
            "called" => rows.Where(r => r.Status is "called" or "serving").ToList(),
            "waiting" => rows.Where(r => r.Status == "waiting").ToList(),
            "priority" => rows.Where(r => r.Priority || r.Transferred).ToList(),
            // نودي عليه أكثر من مرة، أو فاته الدور ورجع لآخر الطابور
            "absent" => rows.Where(r => r.CallCount >= 2 || (r.Status == "waiting" && r.CallCount >= 1)).ToList(),
            _ => rows,
        };
        if (!string.IsNullOrWhiteSpace(q))
        {
            var qn = ArabicText.Norm(q);
            var qh = Nid.Valid(q.Trim()) ? sec.HashNid(q.Trim()) : null;
            rows = rows.Where(r => ArabicText.Norm($"{r.Number} {r.StudentName} {r.StudentCode} {r.ServiceName}").Contains(qn)
                                   || (qh != null && items.First(t => t.Id == r.Id).Student.NidHash == qh)).ToList();
        }
        return Ok(rows);
    }
}
