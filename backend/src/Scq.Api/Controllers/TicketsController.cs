using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using QRCoder;
using Scq.Api.Data;
using Scq.Api.Dtos;
using Scq.Api.Security;
using Scq.Api.Services;

namespace Scq.Api.Controllers;

/// <summary>المرحلتان 4 و6: التذاكر (الطالب، الكشك، الموظف).</summary>
public class TicketsController(AppDbContext db, QueueService queue, Views views, Dispatcher dispatcher, IAiClient ai,
    SecurityService sec, IOptions<ScqOptions> opt) : ApiController
{
    Ticket Mine(int id)
    {
        var t = db.Tickets.Find(id);
        if (t == null || t.StudentId != Me.StudentId) throw new AppError(404, "التذكرة غير موجودة");
        return t;
    }

    Ticket StaffTicket(int id)
    {
        var t = Found(db.Tickets.Find(id), "التذكرة غير موجودة");
        if (!QueueService.CanUseDepartment(Me, t.Service.DepartmentId)) throw new AppError(403, "التذكرة تتبع قسمًا آخر");
        return t;
    }

    // ------------------------------------------------------------ الطالب
    [HttpPost("tickets"), Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> Book(BookIn b)
    {
        var t = await queue.Book(Me.Student!, b.ServiceId, counterId: b.CounterId, slotDate: b.SlotDate, slotTime: b.SlotTime);
        await Commit(db, dispatcher);
        return StatusCode(201, await views.Ticket(t, owner: true));
    }

    [HttpGet("tickets/current"), Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> Current()
    {
        var t = db.Tickets.FirstOrDefault(x => x.StudentId == Me.StudentId && TicketStates.Active.Contains(x.Status));
        return t == null ? Content("null", "application/json") : Ok(await views.Ticket(t, owner: true));
    }

    [HttpGet("tickets/mine"), Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> History(int limit = 20, int offset = 0)
    {
        var outp = new List<TicketOut>();
        foreach (var t in db.Tickets.Where(x => x.StudentId == Me.StudentId).OrderByDescending(x => x.Id).Skip(offset).Take(Math.Min(limit, 100)).ToList())
            outp.Add(await views.Ticket(t, owner: true));
        return Ok(outp);
    }

    /// <summary>«متابعة الدور الحية»: الآن يُخدم، التالي، السابق لك، مكانك، ونسبة التقدم.</summary>
    [HttpGet("tickets/{id:int}/live"), Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> Live(int id) => Ok(await queue.Live(Mine(id)));

    [HttpPost("tickets/{id:int}/arrive"), Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> Arrive(int id, ArriveIn b)
    {
        var t = Mine(id);
        queue.Arrive(t, b.Code, Me);
        await Commit(db, dispatcher);
        return Ok(await views.Ticket(t, owner: true));
    }

    [HttpGet("tickets/{id:int}/qr.png"), Authorize(Roles = Roles.Student)]
    public IActionResult Qr(int id)
    {
        var t = Mine(id);
        using var gen = new QRCodeGenerator();
        var png = new PngByteQRCode(gen.CreateQrCode(t.QrToken, QRCodeGenerator.ECCLevel.M)).GetGraphic(10);
        Response.Headers.CacheControl = "no-store";
        return File(png, "image/png");
    }

    [HttpPost("tickets/{id:int}/cancel"), Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> Cancel(int id)
    {
        var t = Mine(id);
        queue.Cancel(t, Me);
        await Commit(db, dispatcher);
        return Ok(await views.Ticket(t, owner: true));
    }

    [HttpPost("tickets/{id:int}/postpone"), Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> Postpone(int id)
    {
        var t = Mine(id);
        queue.Postpone(t, Me);
        await Commit(db, dispatcher);
        return Ok(await views.Ticket(t, owner: true));
    }

    [HttpPost("tickets/{id:int}/rating"), Authorize(Roles = Roles.Student)]
    public async Task<IActionResult> Rate(int id, RatingIn b)
    {
        var t = Mine(id);
        if (t.Status != TicketStatus.Done) throw new AppError(409, "التقييم متاح بعد انتهاء الخدمة فقط");
        if (db.Ratings.Any(r => r.TicketId == t.Id)) throw new AppError(409, "تم التقييم بالفعل");
        var a = await ai.Sentiment(b.Comment, b.Stars);   // AI-5 من خدمة Python
        var label = a?["label"]?.GetValue<string>();
        var topics = a?["topics"]?.AsArray().Select(x => x!.GetValue<string>()).ToList() ?? new();
        db.Ratings.Add(new Rating { TicketId = t.Id, Stars = b.Stars, Comment = b.Comment.Trim(), Sentiment = label,
            SentimentScore = a?["score"]?.GetValue<double>(), Topics = topics });
        db.SaveChanges();
        return StatusCode(201, new { detail = "شكرًا على تقييمك", sentiment = label, topics });
    }

    // ------------------------------------------------------------ الكشك (للطلاب بدون موبايل)
    [HttpPost("kiosk/tickets")]
    public async Task<IActionResult> Kiosk(KioskBookIn b, [FromHeader(Name = "X-Kiosk-Key")] string? key)
    {
        if (key == null || !CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(key), Encoding.UTF8.GetBytes(opt.Value.KioskKey)))
            throw new AppError(401, "جهاز غير مصرح");
        var st = db.Students.FirstOrDefault(x => x.Code == b.Code.Trim());
        if (st == null || st.NidHash != sec.HashNid(b.NationalId)) throw new AppError(400, "البيانات غير مطابقة لكشف الكلية");
        var t = await queue.Book(st, b.ServiceId, source: "kiosk");
        await Commit(db, dispatcher);
        return StatusCode(201, await views.Ticket(t, owner: true));   // الكشك يطبع الرقم والـ QR
    }

    // ------------------------------------------------------------ الموظف
    [HttpGet("tickets/by-qr/{token}"), Authorize(Roles = Roles.AnyStaff)]
    public async Task<IActionResult> ByQr(string token)
    {
        var t = db.Tickets.FirstOrDefault(x => x.QrToken == token) ?? throw new AppError(404, "التذكرة غير موجودة");
        if (!QueueService.CanUseDepartment(Me, t.Service.DepartmentId)) throw new AppError(403, "التذكرة تتبع قسمًا آخر");
        return Ok(await views.Ticket(t, staff: true));
    }

    async Task<IActionResult> StaffAction(int id, Action<Ticket> act)
    {
        var t = StaffTicket(id);
        act(t);
        await Commit(db, dispatcher);
        return Ok(await views.Ticket(t, staff: true));
    }

    [HttpPost("tickets/{id:int}/serve"), Authorize(Roles = Roles.AnyStaff)]
    public Task<IActionResult> Serve(int id, ServeIn b) => StaffAction(id, t => queue.Serve(t, Me, b.QrToken));

    [HttpPost("tickets/{id:int}/finish"), Authorize(Roles = Roles.AnyStaff)]
    public Task<IActionResult> Finish(int id, FinishIn b) => StaffAction(id, t => queue.Finish(t, Me, b.Note));

    [HttpPost("tickets/{id:int}/absent"), Authorize(Roles = Roles.AnyStaff)]
    public Task<IActionResult> Absent(int id) => StaffAction(id, t => queue.MarkAbsent(t, Me));

    [HttpPost("tickets/{id:int}/recall"), Authorize(Roles = Roles.AnyStaff)]
    public Task<IActionResult> Recall(int id) => StaffAction(id, t => queue.Recall(t, Me));

    [HttpPost("tickets/{id:int}/transfer"), Authorize(Roles = Roles.AnyStaff)]
    public Task<IActionResult> Transfer(int id, TransferIn b) => StaffAction(id, t => queue.Transfer(t, Me, b.ServiceId, b.CounterId));

    /// <summary>أولوية لذوي الهمم/الحالات الخاصة.</summary>
    [HttpPost("tickets/{id:int}/priority"), Authorize(Roles = Roles.AnyStaff)]
    public Task<IActionResult> Priority(int id) => StaffAction(id, t =>
    {
        if (t.Status != TicketStatus.Waiting) throw new AppError(409, "الأولوية تُعطى أثناء الانتظار فقط");
        t.Priority = true;
        queue.LogEvent(t, "priority", Me);
        HttpContext.RequestServices.GetRequiredService<Notifier>().PushDept(t.Service.DepartmentId);
    });
}
