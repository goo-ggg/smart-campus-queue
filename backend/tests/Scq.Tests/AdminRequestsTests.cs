using ClosedXML.Excel;
using Scq.Api;
using Scq.Api.Data;

namespace Scq.Tests;

/// <summary>المرحلة 3 (الإدارة والاستيراد) + المرحلة 6 (الطلبات والمستندات) + المرحلة 8 (التقارير).</summary>
public class AdminRequestsTests
{
    static byte[] Xlsx(params object[][] rows)
    {
        using var wb = new XLWorkbook();
        var ws = wb.AddWorksheet("Sheet1");
        for (var r = 0; r < rows.Length; r++)
            for (var c = 0; c < rows[r].Length; c++) ws.Cell(r + 1, c + 1).Value = XLCellValue.FromObject(rows[r][c]);
        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }

    [Fact]
    public async Task Admin_catalog_crud()
    {
        using var e = new Env();
        var (adm, sup) = (e.Sf("أدمن"), e.Sf("مشرف"));
        var d = await e.Post("/admin/departments", new { name = "الدراسات العليا" }, adm);
        Assert.Equal(403, (await e.Post("/admin/departments", new { name = "x2" }, sup)).Status);   // المشرف لا ينشئ أقسام
        var s = await e.Post("/admin/services", new { department_id = d.I("id"), name = "قيد دراسات عليا", prefix = "G",
            required_documents = new[] { new { name = "شهادة التخرج" } } }, sup);
        Assert.Equal(201, s.Status);
        Assert.Equal("شهادة التخرج", s["required_documents"][0]!["name"]!.GetValue<string>());
        Assert.Equal(422, (await e.Post("/admin/services", new { department_id = d.I("id"), name = "x", prefix = "g1" }, sup)).Status);
        Assert.Equal(422, (await e.Post("/admin/counters", new { department_id = d.I("id"), name = "ش", service_ids = new[] { e.S1 } }, sup)).Status);   // خدمة من قسم آخر
        Assert.Equal(201, (await e.Post("/admin/counters", new { department_id = d.I("id"), name = "شباك 1", service_ids = new[] { s.I("id") } }, sup)).Status);
        Assert.Equal(422, (await e.Put($"/admin/departments/{d.I("id")}/hours", new[] { new { weekday = 0, opens = "14:00", closes = "09:00" } }, sup)).Status);
        Assert.Equal(204, (await e.Put($"/admin/departments/{d.I("id")}/hours", new[] { new { weekday = 0, opens = "09:00", closes = "14:00" } }, sup)).Status);
        Assert.Equal(201, (await e.Post("/admin/holidays", new { day = "2027-01-07", reason = "عيد الميلاد" }, sup)).Status);
        var logs = await e.Get("/admin/audit", adm);
        Assert.Contains(logs.Arr, x => x!["action"]!.GetValue<string>() == "create");
    }

    [Fact]
    public async Task Import_staff_and_students_xlsx()
    {
        using var e = new Env();
        var adm = e.Sf("أدمن");
        var staff = Xlsx(new object[] { "الاسم", "الرقم القومي", "الكود", "القسم", "الدور" },
            new object[] { "موظف مستورد", "28004089966237", "E9", "شؤون الطلاب", "مشرف" },
            new object[] { "بدون رقم", "123", "E8", "شؤون الطلاب", "موظف" });
        var r = await e.Upload("/admin/staff/import", staff, "staff.xlsx", adm);
        Assert.Equal(1, r.I("new"));
        Assert.Equal(3, r["skipped_rows"][0]!.GetValue<int>());
        Assert.Equal(1, (await e.Upload("/admin/staff/import", staff, "staff.xlsx", adm)).I("updated"));
        var students = Xlsx(new object[] { "م", "الكود", "الاسم", "حالة القيد", "رقم البطاقة" },
            new object[] { 1, "900", "طالب جديد", "مستجد", "30701011600011" });
        Assert.Equal(1, (await e.Upload("/admin/students/import?year=2", students, "s.xlsx", adm)).I("new"));
        Assert.Equal(400, (await e.Upload("/admin/staff/import", "not excel"u8.ToArray(), "x.xlsx", adm)).Status);
        // الرقم القومي لا يُخزَّن خامًا
        Assert.Equal("0011", e.Db(db => db.Students.Single(s => s.Code == "900").NidLast4));
        Assert.Equal(new DateOnly(2007, 1, 1), e.Db(db => db.Students.Single(s => s.Code == "900").BirthDate));
    }

    [Fact]
    public async Task Deactivate_user_kicks_sessions()
    {
        using var e = new Env();
        var h = e.St("101");
        var uid = e.UserId(student: "101");
        Assert.Equal(200, (await e.Patch($"/admin/users/{uid}/active?active=false", null, e.Sf("أدمن"))).Status);
        Assert.Equal(401, (await e.Get("/auth/me", h)).Status);
    }

    [Fact]
    public async Task Request_documents_review_flow()
    {
        using var e = new Env();
        var (st, staff) = (e.St("101"), e.Sf("موظف أ"));
        var r = await e.Post("/requests", new { service_id = e.S1, note = "عاوز إثبات قيد للجيش" }, st);
        Assert.Equal(new[] { "صورة البطاقة" }, r["missing_documents"].AsArray().Select(x => x!.GetValue<string>()));
        var rid = r.I("id");
        Assert.Equal(415, (await e.Upload($"/requests/{rid}/documents", "MZ fake exe"u8.ToArray(), "x.png", st)).Status);   // نوع ممنوع حتى لو الاسم .png
        Assert.Equal(422, (await e.Upload($"/requests/{rid}/documents", Png.Make(), "a.png", st, new() { ["required_document_id"] = "999" })).Status);
        var rd = e.Db(db => db.RequiredDocuments.Single(x => x.ServiceId == e.S1 && x.Name == "صورة البطاقة").Id).ToString();
        var doc = await e.Upload($"/requests/{rid}/documents", Png.Make(), "id.png", st, new() { ["required_document_id"] = rd });
        Assert.Equal(201, doc.Status);
        Assert.Equal(422, (await e.Patch($"/documents/{doc.I("id")}", new { status = "rejected" }, staff)).Status);   // لازم سبب
        await e.Patch($"/documents/{doc.I("id")}", new { status = "rejected", reason = "غير واضحة" }, staff);
        Assert.Equal("needs_changes", (await e.Get($"/requests/{rid}", st)).S("status"));
        var good = await e.Upload($"/requests/{rid}/documents", Png.Make(), "id.png", st, new() { ["required_document_id"] = rd });
        Assert.Equal("submitted", (await e.Get($"/requests/{rid}", st)).S("status"));
        Assert.Equal(0x89, (await e.Get($"/documents/{good.I("id")}/file", st)).Bytes[0]);
        Assert.Equal(404, (await e.Get($"/documents/{good.I("id")}/file", e.St("102"))).Status);
        // انتقالات الحالة
        Assert.Equal(409, (await e.Patch($"/requests/{rid}", new { status = "delivered" }, staff)).Status);
        Assert.Equal(200, (await e.Patch($"/requests/{rid}", new { status = "under_review" }, staff)).Status);
        Assert.Equal("ready", (await e.Patch($"/requests/{rid}", new { status = "ready", staff_note = "استلم من شباك 1" }, staff)).S("status"));
        Assert.Equal(200, (await e.Patch($"/requests/{rid}", new { status = "delivered" }, staff)).Status);
        Assert.Equal(403, (await e.Get($"/requests/{rid}", e.Sf("موظف خزينة"))).Status);
        var notes = await e.Get("/notifications", st);
        Assert.Contains(notes.Arr, n => n!["body"]!.GetValue<string>().Contains("جاهز للاستلام"));
        Assert.Equal(204, (await e.Post("/notifications/read-all", null, st)).Status);
        Assert.Empty((await e.Get("/notifications?unread=true", st)).Arr);
    }

    [Fact]
    public async Task Upload_size_limit()
    {
        using var e = new Env(o => o.MaxUploadMb = 0);
        var st = e.St("101");
        var rid = (await e.Post("/requests", new { service_id = e.S1 }, st)).I("id");
        Assert.Equal(413, (await e.Upload($"/requests/{rid}/documents", Png.Make(), "a.png", st)).Status);
    }

    /// <summary>تذاكر منتهية في الأسابيع الماضية.</summary>
    public static void History(Env e, int n = 40) => e.Db(db =>
    {
        var staffUser = db.Users.First(u => u.StaffId != null).Id;
        for (var i = 0; i < n; i++)
        {
            var created = Clock.UtcNow.AddDays(-7 * (1 + i % 4)).AddMinutes(i);
            var t = new Ticket
            {
                Number = $"A-{i:D3}", Seq = i + 1, Day = Clock.Today.AddDays(-7 * (1 + i % 4)), StudentId = 1 + i % 6, ServiceId = e.S1,
                Status = i % 5 != 0 ? TicketStatus.Done : TicketStatus.NoShow, QrToken = $"q{i}", QueueKey = created, CreatedAt = created,
                CalledAt = created.AddMinutes(10), ServingAt = created.AddMinutes(11), FinishedAt = created.AddMinutes(16),
                AheadAtBooking = 2, OpenCountersAtBooking = 1, PredictedWaitMin = 8, ServedBy = staffUser,
            };
            db.Tickets.Add(t);
            db.SaveChanges();
            if (i % 5 != 0) db.Ratings.Add(new Rating { TicketId = t.Id, Stars = 4, Sentiment = "positive", Topics = new() { "الموظف" } });
        }
        db.SaveChanges();
    });

    [Fact]
    public async Task Stats_overview_staff_export_insights()
    {
        using var e = new Env();
        History(e);
        var sup = e.Sf("مشرف");
        var f = Clock.Today.AddDays(-40).ToString("yyyy-MM-dd");
        var o = await e.Get($"/stats/overview?date_from={f}", sup);
        Assert.Equal(40, o.I("total"));
        Assert.Equal(10.0, o["avg_wait_minutes"].GetValue<double>());
        Assert.Equal(5.0, o["avg_service_minutes"].GetValue<double>());
        Assert.Equal(0.2, o["no_show_rate"].GetValue<double>());
        Assert.Equal(4.0, o["avg_rating"].GetValue<double>());
        Assert.Equal(2.0, o["wait_prediction_mae"].GetValue<double>());
        Assert.Equal(32, (await e.Get($"/stats/staff?date_from={f}", sup)).Arr[0]!["served"]!.GetValue<int>());
        var x = await e.Get($"/stats/export.xlsx?date_from={f}", sup);
        Assert.Equal(200, x.Status);
        Assert.Equal("PK"u8.ToArray(), x.Bytes[..2]);
        Assert.Equal(403, (await e.Get("/stats/overview", e.Sf("موظف أ"))).Status);
        var ins = await e.Get($"/ai/ratings-insights?date_from={f}", sup);
        Assert.Equal(32, ins["topics"]["الموظف"]!.GetValue<int>());
    }

    [Fact]
    public async Task Ai_down_fallbacks()
    {
        using var e = new Env();
        var sup = e.Sf("مشرف");
        var a = await e.Post("/ai/assistant", new { question = "ايه الورق المطلوب لإثبات القيد؟" });
        Assert.Equal(200, a.Status);
        Assert.Null(a.Json!["matched"]);
        Assert.Equal(503, (await e.Get($"/ai/forecast?department_id={e.Dept}", sup)).Status);
        var w = await e.Get($"/ai/wait-estimate?service_id={e.S1}");
        Assert.Equal("rule", w.S("method"));
        var live = await e.Get($"/catalog/departments/{e.Dept}/live");
        Assert.Equal(200, live.Status);   // الصفحة تشتغل حتى لو التوقع غير متاح
    }
}
