using Microsoft.AspNetCore.Mvc;
using Scq.Api.Data;
using Scq.Api.Security;
using Scq.Api.Services;

namespace Scq.Api.Controllers;

/// <summary>المرحلة 5: شاشة العرض + WebSocket (أرقام فقط، بدون بيانات شخصية).</summary>
public class DisplayController(AppDbContext db, QueueService queue, Realtime rt, SecurityService sec) : ApiController
{
    [HttpGet("display/departments/{id:int}")]
    public IActionResult Display(int id)
    {
        var d = Found(db.Departments.Find(id), "القسم غير موجود");
        var counters = d.Counters.OrderBy(c => c.Id).Select(c =>
        {
            var cur = queue.CurrentOf(c);
            return new { name = c.Name, is_open = c.IsOpen, current = cur?.Number, status = cur == null ? null : Json.Snake(cur.Status) };
        }).ToList();
        var next = queue.QueueFor(d.Services.Select(s => s.Id)).Take(8).Select(t => t.Number).ToList();
        return Ok(new { department = d.Name, is_open_now = queue.DepartmentOpen(d), counters, next, updated_at = Clock.UtcNow });
    }

    [Route("ws/departments/{id:int}")]
    public async Task WsDepartment(int id)
    {
        if (!HttpContext.WebSockets.IsWebSocketRequest) { HttpContext.Response.StatusCode = 400; return; }
        using var ws = await HttpContext.WebSockets.AcceptWebSocketAsync();
        await rt.Hold($"dept:{id}", ws, HttpContext.RequestAborted);
    }

    [Route("ws/me")]
    public async Task WsMe([FromQuery] string token)
    {
        if (!HttpContext.WebSockets.IsWebSocketRequest) { HttpContext.Response.StatusCode = 400; return; }
        var p = sec.Read(token, "access");
        var u = p == null ? null : db.Users.Find(int.Parse(p.FindFirst("sub")!.Value));
        using var ws = await HttpContext.WebSockets.AcceptWebSocketAsync();
        if (u == null || !u.IsActive || p!.FindFirst("ver")?.Value != u.TokenVersion.ToString())
        {
            await ws.CloseAsync((System.Net.WebSockets.WebSocketCloseStatus)4401, "unauthorized", CancellationToken.None);
            return;
        }
        await rt.Hold($"user:{u.Id}", ws, HttpContext.RequestAborted);
    }
}
