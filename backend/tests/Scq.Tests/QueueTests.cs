using System.Net.WebSockets;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Scq.Api;
using Scq.Api.Data;
using Scq.Api.Services;

namespace Scq.Tests;

/// <summary>المراحل 4-5: الحجز، الطابور، الشبابيك، الإشعارات، الكشك، شاشة العرض.</summary>
public class QueueTests
{
    [Fact]
    public async Task Booking_numbers_position_and_single_active_ticket()
    {
        using var e = new Env();
        var r1 = await e.Book("101", e.S1);
        var r2 = await e.Book("102", e.S1);
        Assert.Equal(201, r1.Status);
        Assert.Equal("A-001", r1.S("number"));
        Assert.Equal("A-002", r2.S("number"));
        Assert.Equal(1, r2.I("position"));
        Assert.False(string.IsNullOrEmpty(r1.S("qr_token")));
        Assert.Equal(409, (await e.Book("101", e.S2)).Status);              // تذكرة نشطة واحدة
        Assert.Equal("B-001", (await e.Book("103", e.S2)).S("number"));   // ترقيم مستقل لكل خدمة
        var cur = await e.Get("/tickets/current", e.St("102"));
        Assert.Equal("A-002", cur.S("number"));
        Assert.Equal(1, cur.I("position"));
        Assert.Equal(5.0, cur["estimated_minutes"].GetValue<double>());
    }

    [Fact]
    public async Task Closed_department_holiday_and_daily_limit()
    {
        using var e = new Env();
        e.Db(db => { db.WorkingHours.Add(new WorkingHour { DepartmentId = e.Dept, Weekday = (Clock.Weekday(Clock.Today) + 1) % 7, Opens = new(9, 0), Closes = new(10, 0) }); db.SaveChanges(); });
        Assert.Equal(409, (await e.Book("101", e.S1)).Status);   // خارج المواعيد (اليوم ليس من أيام العمل)
        e.Db(db => { db.WorkingHours.RemoveRange(db.WorkingHours); db.Holidays.Add(new Holiday { Day = Clock.Today, Reason = "عيد" }); db.SaveChanges(); });
        Assert.Equal(409, (await e.Book("101", e.S1)).Status);   // إجازة
        e.Db(db => { db.Holidays.RemoveRange(db.Holidays); db.Services.Find(e.S1)!.DailyLimit = 1; db.SaveChanges(); });
        Assert.Equal(201, (await e.Book("101", e.S1)).Status);
        Assert.Equal(409, (await e.Book("102", e.S1)).Status);   // الحد اليومي
    }

    [Fact]
    public async Task Full_staff_flow_with_notifications_and_events()
    {
        using var e = new Env();
        var t = await e.Book("101", e.S1);
        await e.Book("102", e.S1);
        var staff = e.Sf("موظف أ");
        Assert.Equal(403, (await e.Post($"/counters/{e.Counter("شباك 1")}/call-next", null, staff)).Status);   // قبل فتح الشباك
        var cid = await e.Open("شباك 1", "موظف أ");
        var called = await e.Post($"/counters/{cid}/call-next", null, staff);
        Assert.Equal("A-001", called.S("number"));
        Assert.Equal("called", called.S("status"));
        Assert.Equal("101", called.S("student_code"));
        Assert.Equal(409, (await e.Post($"/counters/{cid}/call-next", null, staff)).Status);   // أنهِ الحالية أولًا
        var id = t.I("id");
        Assert.Equal(400, (await e.Post($"/tickets/{id}/serve", new { qr_token = "wrong" }, staff)).Status);
        Assert.Equal(200, (await e.Post($"/tickets/{id}/serve", new { qr_token = t.S("qr_token") }, staff)).Status);
        Assert.Equal("done", (await e.Post($"/tickets/{id}/finish", new { note = "تم" }, staff)).S("status"));
        Assert.Equal(403, (await e.Post($"/tickets/{id}/recall", null, e.Sf("موظف ب"))).Status);   // ليست على شباكه
        Assert.Equal(new[] { "booked", "called", "done" }, e.Kinds(student: "101"));
        Assert.Contains("near", e.Kinds(student: "102"));
        var events = e.Db(db => db.TicketEvents.Where(x => x.TicketId == id).OrderBy(x => x.Id).Select(x => x.Action).ToList());
        Assert.Equal(new[] { "booked", "called", "serving", "done" }, events);
    }

    [Fact]
    public async Task Counter_rules()
    {
        using var e = new Env();
        var a = e.Sf("موظف أ");
        var cid = await e.Open("شباك 1", "موظف أ");
        Assert.Equal(409, (await e.Post($"/counters/{cid}/open", null, e.Sf("موظف ب"))).Status);                 // مشغول
        Assert.Equal(409, (await e.Post($"/counters/{e.Counter("شباك 2")}/open", null, a)).Status);              // شباك واحد للموظف
        Assert.Equal(403, (await e.Post($"/counters/{e.Counter("شباك الخزينة")}/open", null, a)).Status);        // قسم آخر
        var empty = await e.Post($"/counters/{cid}/call-next", null, a);
        Assert.Equal(200, empty.Status);
        Assert.Null(empty.Json);                                                                                  // طابور فاضي
        Assert.False((await e.Post($"/counters/{cid}/close", null, a))["is_open"].GetValue<bool>());
    }

    [Fact]
    public async Task Priority_goes_first()
    {
        using var e = new Env();
        await e.Book("101", e.S1);
        var b = await e.Book("102", e.S1);
        Assert.Equal(200, (await e.Post($"/tickets/{b.I("id")}/priority", null, e.Sf("موظف أ"))).Status);
        var cid = await e.Open("شباك 1", "موظف أ");
        Assert.Equal(b.I("id"), (await e.Post($"/counters/{cid}/call-next", null, e.Sf("موظف أ"))).I("id"));
    }

    [Fact]
    public async Task Absent_requeues_to_end_once()
    {
        using var e = new Env();
        var staff = e.Sf("موظف أ");
        var t = await e.Book("101", e.S1);
        await e.Book("102", e.S1);
        var cid = await e.Open("شباك 1", "موظف أ");
        await e.Post($"/counters/{cid}/call-next", null, staff);
        var r = await e.Post($"/tickets/{t.I("id")}/absent", null, staff);
        Assert.Equal("waiting", r.S("status"));
        Assert.Equal(1, r.I("position"));   // رجع لآخر الطابور
        Assert.Equal("A-002", (await e.Post($"/counters/{cid}/call-next", null, staff)).S("number"));
    }

    [Fact]
    public async Task Called_ticket_expires_after_grace()
    {
        using var e = new Env();
        var t = await e.Book("101", e.S1);
        var cid = await e.Open("شباك 1", "موظف أ");
        await e.Post($"/counters/{cid}/call-next", null, e.Sf("موظف أ"));
        e.Db(db => { var x = db.Tickets.Find(t.I("id"))!; x.CalledAt = Clock.UtcNow.AddMinutes(-10); x.RequeueCount = 1; db.SaveChanges(); });
        var expired = e.Scoped(sp =>
        {
            var r = sp.GetRequiredService<QueueService>().ExpireCalled(e.Dept);
            sp.GetRequiredService<AppDbContext>().SaveChanges();
            return r.Count;
        });
        Assert.Equal(1, expired);
        Assert.Equal(TicketStatus.NoShow, e.Db(db => db.Tickets.Find(t.I("id"))!.Status));
    }

    [Fact]
    public async Task Transfer_keeps_seniority()
    {
        using var e = new Env();
        var staff = e.Sf("موظف أ");
        var t = await e.Book("101", e.S1);
        await e.Book("102", e.S2);
        var cid = await e.Open("شباك 1", "موظف أ");
        await e.Post($"/counters/{cid}/call-next", null, staff);
        var r = await e.Post($"/tickets/{t.I("id")}/transfer", new { service_id = e.S2 }, staff);
        Assert.Equal("waiting", r.S("status"));
        Assert.Equal(e.S2, r.I("service_id"));
        Assert.Equal(0, r.I("position"));   // قبل اللي حجز بعده
    }

    [Fact]
    public async Task Cancel_postpone_rating()
    {
        using var e = new Env();
        var h = e.St("101");
        var t = await e.Book("101", e.S1);
        var id = t.I("id");
        await e.Book("102", e.S1);
        Assert.Equal(1, (await e.Post($"/tickets/{id}/postpone", null, h)).I("position"));
        Assert.Equal(409, (await e.Post($"/tickets/{id}/postpone", null, h)).Status);              // مرة واحدة
        Assert.Equal(409, (await e.Post($"/tickets/{id}/rating", new { stars = 5 }, h)).Status);   // لسه
        Assert.Equal(404, (await e.Post($"/tickets/{id}/cancel", null, e.St("102"))).Status);      // مش بتاعه
        Assert.Equal("cancelled", (await e.Post($"/tickets/{id}/cancel", null, h)).S("status"));
        await e.Book("101", e.S1);                                                                  // يقدر يحجز تاني
        var staff = e.Sf("موظف ب");
        var cid = await e.Open("شباك 2", "موظف ب");
        e.Db(db => { db.Counters.Find(cid)!.Services.Add(db.Services.Find(e.S1)!); db.SaveChanges(); });
        var first = await e.Post($"/counters/{cid}/call-next", null, staff);
        var fid = first.I("id");
        await e.Post($"/tickets/{fid}/serve", new { }, staff);
        await e.Post($"/tickets/{fid}/finish", new { }, staff);
        var owner = e.St(first.S("student_code"));
        var r = await e.Post($"/tickets/{fid}/rating", new { stars = 2, comment = "الانتظار كان طويل والموظف مش متعاون" }, owner);
        Assert.Equal(201, r.Status);   // يتسجل حتى لو خدمة الذكاء متوقفة (sentiment = null)
        Assert.Equal(409, (await e.Post($"/tickets/{fid}/rating", new { stars = 5 }, owner)).Status);
    }

    [Fact]
    public async Task Kiosk_qr_and_display()
    {
        using var e = new Env();
        var key = new Dictionary<string, string> { ["X-Kiosk-Key"] = "kiosk-test" };
        Assert.Equal(401, (await e.Post("/kiosk/tickets", new { code = "104", national_id = "30604241600004", service_id = e.S1 }, null,
            new() { ["X-Kiosk-Key"] = "bad" })).Status);
        Assert.Equal(400, (await e.Post("/kiosk/tickets", new { code = "104", national_id = "30604241600005", service_id = e.S1 }, null, key)).Status);
        var t = await e.Post("/kiosk/tickets", new { code = "104", national_id = "30604241600004", service_id = e.S1 }, null, key);
        Assert.Equal("A-001", t.S("number"));
        Assert.Equal("104", (await e.Get($"/tickets/by-qr/{t.S("qr_token")}", e.Sf("موظف أ"))).S("student_code"));
        Assert.Equal(403, (await e.Get($"/tickets/by-qr/{t.S("qr_token")}", e.Sf("موظف خزينة"))).Status);
        var d = await e.Get($"/display/departments/{e.Dept}");
        Assert.Equal("A-001", d["next"][0]!.GetValue<string>());
        Assert.DoesNotContain("student", d.Json!.ToJsonString());
        var t5 = await e.Book("105", e.S2);
        var png = await e.Get($"/tickets/{t5.I("id")}/qr.png", e.St("105"));
        Assert.Equal(200, png.Status);
        Assert.Equal(new byte[] { 0x89, (byte)'P', (byte)'N', (byte)'G' }, png.Bytes[..4]);
    }

    [Fact]
    public async Task Websocket_display_receives_call()
    {
        using var e = new Env();
        await e.Book("101", e.S1);
        var cid = await e.Open("شباك 1", "موظف أ");
        var ws = await e.Server.CreateWebSocketClient().ConnectAsync(new Uri(e.Server.BaseAddress, $"ws/departments/{e.Dept}"), CancellationToken.None);
        await e.Post($"/counters/{cid}/call-next", null, e.Sf("موظف أ"));
        var msgs = new List<JsonNode>();
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        var buf = new byte[4096];
        while (msgs.Count < 2)
        {
            var r = await ws.ReceiveAsync(buf, cts.Token);
            msgs.Add(JsonNode.Parse(Encoding.UTF8.GetString(buf, 0, r.Count))!);
        }
        Assert.Contains(msgs, m => m["type"]?.GetValue<string>() == "called" && m["number"]?.GetValue<string>() == "A-001"
                                   && m["counter"]?.GetValue<string>() == "شباك 1");
        ws.Abort();
    }

    [Fact]
    public async Task Catalog_is_public()
    {
        using var e = new Env();
        var deps = await e.Get("/catalog/departments");
        var s = deps.Arr[0]!["services"]!.AsArray().First(x => x!["id"]!.GetValue<int>() == e.S1)!;
        Assert.Equal("صورة البطاقة", s["required_documents"]![0]!["name"]!.GetValue<string>());
        Assert.True(deps.Arr[0]!["is_open_now"]!.GetValue<bool>());
    }
}
