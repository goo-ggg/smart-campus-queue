using System.IdentityModel.Tokens.Jwt;
using Scq.Api;
using Scq.Api.Data;

namespace Scq.Tests;

/// <summary>اختبارات مطابقة الشاشات: كل اختبار = شاشة من التصميم، وكل Assert = ميزة ظاهرة فيها (نفس docs/SCREENS-MATRIX.md).</summary>
public class ScreensTests
{
    static readonly string Tomorrow = Clock.Today.AddDays(1).ToString("yyyy-MM-dd");

    static void SetService(Env e, int id, Action<Service> f) => e.Db(db => { f(db.Services.Find(id)!); db.SaveChanges(); });
    static IEnumerable<string> Strs(System.Text.Json.Nodes.JsonNode n) => n.AsArray().Select(x => x!.GetValue<string>());

    // ============================================================ الصفحة الرئيسية
    [Fact]
    public async Task S01_landing_summary()
    {
        using var e = new Env();
        await e.Open("شباك 1", "موظف أ");
        var s = await e.Get("/catalog/summary");
        Assert.Equal(1, s.I("open_counters"));
        Assert.True(s.Json!.AsObject().ContainsKey("avg_wait_minutes"));
    }

    // ============================================================ الدخول والتسجيل
    [Fact]
    public async Task S03_login_nid_or_email_and_remember_me()
    {
        using var e = new Env();
        await e.Post("/auth/student/register", new { code = "101", national_id = "30604241600001", password = Env.PW, email = "Student@Mans.edu.eg", accept_terms = true });
        Assert.Equal(200, (await e.Post("/auth/login", new { identifier = "30604241600001", password = Env.PW })).Status);
        var r = await e.Post("/auth/login", new { identifier = "student@mans.edu.eg", password = Env.PW, remember = true });
        Assert.Equal(200, r.Status);
        var jwt = new JwtSecurityTokenHandler().ReadJwtToken(r.S("refresh_token"));
        Assert.Equal(30, Math.Round((jwt.ValidTo - jwt.IssuedAt).TotalDays));   // «تذكرني» = 30 يوم
        Assert.Equal(401, (await e.Post("/auth/login", new { identifier = "x@y.com", password = Env.PW })).Status);
        Assert.Equal(422, (await e.Post("/auth/login", new { identifier = "123", password = Env.PW })).Status);
    }

    [Fact]
    public async Task S04_register_student_form()
    {
        using var e = new Env();
        object Body(string confirm = Env.PW, bool terms = true, int year = 1) => new
        {
            full_name = "طالب 1", code = "101", national_id = "30604241600001", email = "s1@mans.edu.eg",
            division = "تكنولوجيا التعليم والحاسب الآلي", academic_year = year, password = Env.PW, confirm_password = confirm, accept_terms = terms,
        };
        Assert.Equal(422, (await e.Post("/auth/student/register", Body(confirm: "Other1234"))).Status);
        Assert.Equal(422, (await e.Post("/auth/student/register", Body(terms: false))).Status);
        Assert.Equal(400, (await e.Post("/auth/student/register", Body(year: 3))).Status);
        Assert.Equal(201, (await e.Post("/auth/student/register", Body())).Status);
        Assert.Equal("تكنولوجيا التعليم والحاسب الآلي", e.Db(db => db.Students.Single(s => s.Code == "101").Division));
    }

    [Fact]
    public async Task S05_register_staff_roster_or_pending_approval()
    {
        using var e = new Env();
        e.Db(db => { db.Staff.Add(new Staff { FullName = "موظف كشف", NidHash = e.Sec.HashNid("28004089966237"), NidLast4 = "6237", JobCode = "58249", DepartmentId = e.Dept }); db.SaveChanges(); });
        object Body(string nid, string job = "58249", string email = "emp@mans.edu.eg", int? dept = null) => new
        {
            full_name = "موظف كشف تجربة", job_code = job, email, password = Env.PW, confirm_password = Env.PW, accept_terms = true,
            job_title = "أخصائي شؤون طلاب", national_id = nid, department_id = dept,
        };
        Assert.Equal(400, (await e.Post("/auth/staff/register", Body("28004089966237", job: "000"))).Status);
        var r = await e.Post("/auth/staff/register", Body("28004089966237"));
        Assert.Equal("active", r.S("status"));
        Assert.False(string.IsNullOrEmpty(r.S("access_token")));
        var p = await e.Post("/auth/staff/register", Body("28104089966238", email: "new@mans.edu.eg", dept: e.Dept));
        Assert.Equal("pending_approval", p.S("status"));
        for (var i = 0; i < 50 && e.Mail.Sent.Count < 2; i++) await Task.Delay(50);   // رسالة التسجيل تُرسل في الخلفية
        Assert.Contains(e.Mail.Sent, m => m.to == "emp@mans.edu.eg" && m.subject == "تم إنشاء حسابك بنجاح");
        Assert.Contains(e.Mail.Sent, m => m.to == "new@mans.edu.eg" && m.subject == "تم استلام طلب التسجيل");
        var login = new { identifier = "new@mans.edu.eg", password = Env.PW };
        Assert.Equal(403, (await e.Post("/auth/login", login)).Status);   // في انتظار الاعتماد
        var adm = e.Sf("أدمن");
        var pend = await e.Get("/admin/staff?pending=true", adm);
        Assert.Single(pend.Arr);
        Assert.True((await e.Post($"/admin/staff/{pend.Arr[0]!["id"]}/approve", null, adm))["is_approved"].GetValue<bool>());
        Assert.Equal(200, (await e.Post("/auth/login", login)).Status);
    }

    [Fact]
    public async Task S06_reset_password_logs_out_everywhere()
    {
        using var e = new Env();
        var tok = await e.Post("/auth/student/register", new { code = "101", national_id = "30604241600001", password = Env.PW, email = "r@t.eg", accept_terms = true });
        await e.Post("/auth/password/forgot", new { national_id = "30604241600001" });
        var token = e.Mail.Sent.Single(m => m.subject == "استعادة كلمة المرور").body.Split("token=")[1].Trim();
        await e.Post("/auth/password/reset", new { token, new_password = "NewPass99" });
        Assert.Equal(401, (await e.Get("/auth/me", tok.S("access_token"))).Status);
    }

    // ============================================================ الحجز: الخطوة 1
    [Fact]
    public async Task S07_step1_choose_service()
    {
        using var e = new Env();
        SetService(e, e.S1, s => { s.Category = "الشهادات"; s.Fee = 50; s.PaymentNote = "إلكتروني (ميزة/فيزا)"; });
        var deps = await e.Get("/catalog/departments");
        var d = deps.Arr.First(x => x!["id"]!.GetValue<int>() == e.Dept)!;
        Assert.Contains(d["status"]!.GetValue<string>(), new[] { "instant", "fast", "available", "high", "closed" });
        Assert.NotNull(d["congestion_percent"]);
        var s = d["services"]!.AsArray().First(x => x!["id"]!.GetValue<int>() == e.S1)!;
        Assert.Equal(50, s["fee"]!.GetValue<double>());
        Assert.Equal(new[] { "شباك 1" }, Strs(s["counters"]!));
        Assert.Equal(new[] { 0, 0 }, s["estimated_range"]!.AsArray().Select(x => x!.GetValue<int>()));
        Assert.Equal(new[] { "الشهادات" }, Strs(d["categories"]!));
        var found = await e.Get("/catalog/departments?q=اثبات");
        Assert.Equal(new[] { "إثبات قيد" }, found.Arr[0]!["services"]!.AsArray().Select(x => x!["name"]!.GetValue<string>()));
    }

    // ============================================================ الحجز: الخطوة 2
    [Fact]
    public async Task S08_step2_documents_and_conditions()
    {
        using var e = new Env();
        var st = e.St("101");
        SetService(e, e.S1, s => s.Conditions = new()
        {
            new() { Type = "enrolled", Label = "سريان القيد الأكاديمي" },
            new() { Type = "years", Years = new() { 4 }, Label = "طلاب الفرقة الرابعة فقط" },
            new() { Type = "manual", Label = "إحضار أصول المستندات" },
        });
        var el = await e.Get($"/catalog/services/{e.S1}/eligibility", st);
        Assert.False(el["eligible"].GetValue<bool>());
        Assert.Equal(new[] { "verified", "failed", "manual" }, el["conditions"].AsArray().Select(x => x!["status"]!.GetValue<string>()));
        Assert.Equal(409, (await e.Post("/requests", new { service_id = e.S1 }, st)).Status);
        Assert.Equal(409, (await e.Book("101", e.S1)).Status);
        SetService(e, e.S1, s => s.Conditions = new() { new() { Type = "years", Years = new() { 1 }, Label = "الفرقة الأولى" } });
        var r = await e.Post("/requests", new { service_id = e.S1 }, st);
        var docs = (await e.Get($"/catalog/services/{e.S1}"))["required_documents"].AsArray();
        Assert.Equal(new[] { true, false }, docs.Select(d => d!["is_mandatory"]!.GetValue<bool>()));
        Assert.Equal(new[] { "صورة البطاقة" }, Strs(r["missing_documents"]));
        var up = await e.Upload($"/requests/{r.I("id")}/documents", Png.Make(), "id.png", st, new() { ["required_document_id"] = docs[0]!["id"]!.ToString() });
        Assert.Equal(201, up.Status);
        Assert.True(up["quality"]["ok"]!.GetValue<bool>());
        Assert.Empty((await e.Get($"/requests/{r.I("id")}", st))["missing_documents"].AsArray());
    }

    // ============================================================ الحجز: الخطوة 3
    [Fact]
    public async Task S09_step3_congestion_days_slots_and_appointment()
    {
        using var e = new Env();
        var live = await e.Get($"/catalog/departments/{e.Dept}/live");
        foreach (var k in new[] { "congestion_percent", "waiting", "active_counters", "total_counters", "avg_service_minutes" })
            Assert.True(live.Json!.AsObject().ContainsKey(k), k);
        var days = await e.Get($"/catalog/services/{e.S1}/days");
        Assert.Equal(7, days.Arr.Count);
        Assert.True(days.Arr[1]!["available_slots"]!.GetValue<int>() > 0);
        var slots = (await e.Get($"/catalog/services/{e.S1}/slots?date={Tomorrow}")).Arr;
        Assert.Equal("09:00", slots[0]!["start"]!.GetValue<string>());
        Assert.Equal(3, slots[0]!["capacity"]!.GetValue<int>());
        Assert.Equal(1, slots.Count(s => s!["recommended"]!.GetValue<bool>()));
        foreach (var code in new[] { "101", "102", "103" })
        {
            var r = await e.Book(code, e.S1, new { slot_date = Tomorrow, slot_time = "09:00" });
            Assert.Equal(201, r.Status);
            Assert.NotNull(r.Json!["scheduled_for"]);
        }
        Assert.Equal(409, (await e.Book("104", e.S1, new { slot_date = Tomorrow, slot_time = "09:00" })).Status);   // الفترة اكتملت
        Assert.Equal(409, (await e.Book("104", e.S1, new { slot_date = Tomorrow, slot_time = "09:07" })).Status);   // فترة غير موجودة
        var cid = await e.Open("شباك 1", "موظف أ");
        Assert.Null((await e.Post($"/counters/{cid}/call-next", null, e.Sf("موظف أ"))).Json);   // صاحب الموعد لا يُستدعى اليوم
    }

    [Fact]
    public async Task S09_step3_counter_choice_and_smart_routing()
    {
        using var e = new Env();
        await e.Open("شباك 1", "موظف أ");
        var c2 = await e.Open("شباك 2", "موظف ب");
        var rows = (await e.Get($"/catalog/services/{e.S2}/counters")).Arr;
        Assert.Equal(new[] { "شباك 1", "شباك 2" }, rows.Select(r => r!["name"]!.GetValue<string>()));
        Assert.Equal(1, rows.Count(r => r!["recommended"]!.GetValue<bool>()));
        Assert.Equal("موظف أ", rows[0]!["operator"]!.GetValue<string>());
        Assert.Equal("available", rows[0]!["status"]!.GetValue<string>());
        var t = await e.Book("104", e.S2, new { counter_id = c2 });
        Assert.Equal("شباك 2", t.S("counter_name"));
        Assert.Equal(422, (await e.Book("105", e.S2, new { counter_id = e.Counter("شباك الخزينة") })).Status);
        Assert.Null((await e.Post($"/counters/{e.Counter("شباك 1")}/call-next", null, e.Sf("موظف أ"))).Json);
        Assert.Equal(t.I("id"), (await e.Post($"/counters/{c2}/call-next", null, e.Sf("موظف ب"))).I("id"));
    }

    // ============================================================ الحجز: الخطوة 4 + المتابعة الحية
    [Fact]
    public async Task S10_step4_smart_ticket_and_live_tracking()
    {
        using var e = new Env();
        foreach (var code in new[] { "101", "102", "103" }) await e.Book(code, e.S1);
        var t = await e.Get("/tickets/current", e.St("103"));
        Assert.StartsWith("SCQ-", t.S("ref"));
        Assert.Equal("A-003", t.S("number"));
        Assert.Equal(2, t.I("position"));
        Assert.Equal(new[] { 8, 12 }, t["estimated_range"].AsArray().Select(x => x!.GetValue<int>()));
        Assert.NotNull(t.Json!["valid_until"]);
        var cid = await e.Open("شباك 1", "موظف أ");
        await e.Post($"/counters/{cid}/call-next", null, e.Sf("موظف أ"));
        var lv = await e.Get($"/tickets/{t.I("id")}/live", e.St("103"));
        var ns = Assert.Single(lv["now_serving"].AsArray())!;
        Assert.Equal(("شباك 1", "A-001", "called"), (ns["counter"]!.GetValue<string>(), ns["number"]!.GetValue<string>(), ns["status"]!.GetValue<string>()));
        Assert.Equal("A-002", lv.S("next_number"));
        Assert.Equal("A-002", lv.S("previous_number"));
        Assert.Equal(1, lv.I("position"));
        Assert.Equal(50, lv.I("progress_percent"));
    }

    // ============================================================ بوابة الطالب
    [Fact]
    public async Task S11_student_home_arrival_and_feedback()
    {
        using var e = new Env();
        e.Db(db => { var d = db.Departments.Find(e.Dept)!; d.CheckinCode = "HALL-1"; d.Location = "الدور الأرضي"; db.SaveChanges(); });
        var st = e.St("101");
        var t = await e.Book("101", e.S1);
        Assert.Equal(400, (await e.Post($"/tickets/{t.I("id")}/arrive", new { code = "bad" }, st)).Status);
        Assert.True((await e.Post($"/tickets/{t.I("id")}/arrive", new { code = "HALL-1" }, st))["arrived"].GetValue<bool>());
        var cid = await e.Open("شباك 1", "موظف أ");
        Assert.True((await e.Get($"/counters/{cid}/queue", e.Sf("موظف أ"))).Arr[0]!["arrived"]!.GetValue<bool>());   // الموظف يرى أنه في الصالة
        Assert.Equal("cancelled", (await e.Post($"/tickets/{t.I("id")}/cancel", null, st)).S("status"));
        Assert.Equal(201, (await e.Post("/feedback", new { kind = "complaint", department_id = e.Dept, details = "الزحمة وحشة جدا والانتظار طويل" }, st)).Status);
        var fb = await e.Get("/feedback", e.Sf("مشرف"));
        Assert.Equal("complaint", fb.Arr[0]!["kind"]!.GetValue<string>());
        Assert.Equal(403, (await e.Get("/feedback", st)).Status);
    }

    [Fact]
    public async Task S12_student_profile_from_nid_and_prefs()
    {
        using var e = new Env();
        e.Db(db => { var s = db.Students.Single(x => x.Code == "102"); s.BirthDate = new DateOnly(2006, 4, 24); s.Governorate = "الغربية"; db.SaveChanges(); });
        var st = e.St("102");
        var p = await e.Get("/profile", st);
        Assert.EndsWith("0002", p.S("national_id_masked"));
        Assert.Equal("الغربية", p.S("governorate"));
        Assert.Equal("2006-04-24", p.S("birth_date"));
        Assert.DoesNotContain("30604241600002", p.Json!.ToJsonString());
        Assert.Equal(422, (await e.Patch("/profile", new { phone = "123" }, st)).Status);
        p = await e.Patch("/profile", new { phone = "01012345678", prefs = new { near_turn = false } }, st);
        Assert.Equal("01012345678", p.S("phone"));
        Assert.False(p["prefs"]["near_turn"]!.GetValue<bool>());
        await e.Book("101", e.S1);
        await e.Book("102", e.S1);
        var cid = await e.Open("شباك 1", "موظف أ");
        await e.Post($"/counters/{cid}/call-next", null, e.Sf("موظف أ"));
        Assert.DoesNotContain("near", e.Kinds(student: "102"));   // احترم تفضيل الطالب
        Assert.Contains("booked", e.Kinds(student: "102"));
    }

    // ============================================================ لوحة الموظف
    [Fact]
    public async Task S13_staff_home_kpis_and_pause()
    {
        using var e = new Env();
        var staff = e.Sf("موظف أ");
        var cid = await e.Open("شباك 1", "موظف أ");
        await e.Book("101", e.S1);
        await e.Book("102", e.S1);
        var d = await e.Get("/stats/today", staff);
        Assert.Equal((2, 2, 40, "شباك 1"), (d.I("waiting_now"), d.I("joined_last_15m"), d.I("daily_target"), d.S("scope")));
        Assert.True((await e.Post($"/counters/{cid}/pause", null, staff))["is_paused"].GetValue<bool>());
        Assert.Equal(409, (await e.Post($"/counters/{cid}/call-next", null, staff)).Status);
        Assert.Equal(0, (await e.Get($"/catalog/services/{e.S1}")).I("open_counters"));
        await e.Post($"/counters/{cid}/resume", null, staff);
        Assert.Equal("A-001", (await e.Post($"/counters/{cid}/call-next", null, staff)).S("number"));
    }

    [Fact]
    public async Task S14_staff_queue_management()
    {
        using var e = new Env();
        var (a, b) = (e.Sf("موظف أ"), e.Sf("موظف ب"));
        foreach (var code in new[] { "101", "102", "103" }) await e.Book(code, e.S2);
        var cid = await e.Open("شباك 1", "موظف أ");
        var c2 = await e.Open("شباك 2", "موظف ب");
        var q = (await e.Get($"/counters/{cid}/queue", a)).Arr;
        Assert.Equal(new[] { "B-001", "B-002", "B-003" }, q.Select(r => r!["number"]!.GetValue<string>()));
        Assert.Equal("B-002", (await e.Get($"/counters/{cid}/queue?q=طالب 2", a)).Arr[0]!["number"]!.GetValue<string>());
        Assert.Equal("B-003", (await e.Get($"/counters/{cid}/queue?q=30604241600003", a)).Arr[0]!["number"]!.GetValue<string>());   // بحث بالرقم القومي (بالبصمة)
        Assert.Equal(422, (await e.Get($"/counters/{cid}/queue?filter=bad", a)).Status);
        var third = q[2]!["id"]!.GetValue<int>();
        var r1 = await e.Post($"/counters/{cid}/call/{third}", null, a);   // نداء فوري خارج الترتيب
        Assert.Equal("B-003", r1.S("number"));
        Assert.Equal(1, r1.I("call_count"));
        Assert.NotNull(r1.Json!["grace_deadline"]);
        Assert.Equal(2, (await e.Post($"/tickets/{third}/recall", null, a)).I("call_count"));
        Assert.Equal(third, (await e.Get($"/counters/{cid}/queue?filter=absent", a)).Arr[0]!["id"]!.GetValue<int>());
        Assert.Equal(200, (await e.Post($"/tickets/{q[1]!["id"]}/priority", null, a)).Status);
        Assert.Equal(new[] { "B-002" }, (await e.Get($"/counters/{cid}/queue?filter=priority", a)).Arr.Select(x => x!["number"]!.GetValue<string>()));
        var t = await e.Post($"/tickets/{third}/transfer", new { counter_id = c2 }, a);
        Assert.Equal(("waiting", "شباك 2", true), (t.S("status"), t.S("counter_name"), t["transferred"].GetValue<bool>()));
        Assert.Contains("transfer", e.Kinds(staff: "موظف ب"));   // «إشعار عند تحويل تذكرة إلى شباكك»
        Assert.Equal("B-002", (await e.Post($"/counters/{c2}/call-next", null, b)).S("number"));   // الأولوية تسبق الجميع
        Assert.Contains(third, (await e.Get($"/counters/{c2}/queue", b)).Arr.Select(x => x!["id"]!.GetValue<int>()));
        Assert.DoesNotContain(third, (await e.Get($"/counters/{cid}/queue", a)).Arr.Select(x => x!["id"]!.GetValue<int>()));
    }

    [Fact]
    public async Task S15_requests_documents_review_and_proactive_check()
    {
        using var e = new Env();
        SetService(e, e.S1, s => s.Fee = 50);
        var (st, staff) = (e.St("101"), e.Sf("موظف أ"));
        var r = await e.Post("/requests", new { service_id = e.S1 }, st);
        Assert.Equal("unpaid", r.S("payment_status"));
        Assert.Equal(50, r["fee"].GetValue<double>());
        var t = await e.Book("101", e.S1);
        var cid = await e.Open("شباك 1", "موظف أ");
        var up = (await e.Get($"/requests/upcoming?counter_id={cid}", staff)).Arr[0]!;
        Assert.Equal(t.S("number"), up["ticket"]!.GetValue<string>());
        Assert.False(up["ready"]!.GetValue<bool>());
        Assert.Contains("ناقص: صورة البطاقة", Strs(up["issues"]!));
        Assert.Contains("الرسوم غير مسددة", Strs(up["issues"]!));
        var s = await e.Get("/requests/summary", staff);
        Assert.Equal((1, 0, 0, 1), (s.I("today_incoming"), s.I("complete"), s.I("under_review"), s.I("needs_completion")));
        var rd = e.Db(db => db.Services.Find(e.S1)!.RequiredDocuments[0].Id).ToString();
        await e.Upload($"/requests/{r.I("id")}/documents", Png.Make(), "id.png", st, new() { ["required_document_id"] = rd });
        await e.Patch($"/requests/{r.I("id")}/payment", new { status = "paid_electronic", @ref = "992381" }, staff);
        Assert.Equal("paid_electronic", (await e.Get($"/counters/{cid}/queue", staff)).Arr[0]!["payment_status"]!.GetValue<string>());
        Assert.Equal(r.I("id"), (await e.Get($"/requests?q={t.S("number")}", staff)).Arr[0]!["id"]!.GetValue<int>());
        var done = await e.Post($"/requests/{r.I("id")}/approve-documents", null, staff);
        Assert.Equal("ready", done.S("status"));
        Assert.All(done["documents"].AsArray(), d => Assert.Equal("accepted", d!["status"]!.GetValue<string>()));
        Assert.True((await e.Get($"/requests/upcoming?counter_id={cid}", staff)).Arr[0]!["ready"]!.GetValue<bool>());
    }

    static async Task<(string staff, int cid)> ServeSome(Env e)
    {
        var staff = e.Sf("موظف أ");
        var cid = await e.Open("شباك 1", "موظف أ");
        foreach (var code in new[] { "101", "102", "103" }) await e.Book(code, e.S1);
        for (var i = 0; i < 3; i++)
        {
            var t = await e.Post($"/counters/{cid}/call-next", null, staff);
            if (i == 2)
            {
                await e.Post($"/tickets/{t.I("id")}/absent", null, staff);   // يرجع للطابور
                t = await e.Post($"/counters/{cid}/call-next", null, staff);
                await e.Post($"/tickets/{t.I("id")}/absent", null, staff);   // غياب نهائي
                continue;
            }
            await e.Post($"/tickets/{t.I("id")}/serve", new { }, staff);
            await e.Post($"/tickets/{t.I("id")}/finish", new { }, staff);
            await e.Post($"/tickets/{t.I("id")}/rating", new { stars = 5, comment = "سريع وممتاز" }, e.St(i == 0 ? "101" : "102"));
        }
        return (staff, cid);
    }

    [Fact]
    public async Task S16_counter_performance()
    {
        using var e = new Env();
        var (staff, cid) = await ServeSome(e);
        var d = await e.Get($"/stats/today?counter_id={cid}", staff);
        Assert.Equal((2, 1, 67, 100), (d.I("done_today"), d.I("no_shows"), d.I("attendance_percent"), d.I("call_compliance_percent")));
        Assert.Equal(5.0, d["rating"]["avg"]!.GetValue<double>());
        Assert.Equal(2, d["rating"]["count"]!.GetValue<int>());
        Assert.Equal(1, d["rating"]["latest"]![0]!["academic_year"]!.GetValue<int>());
        Assert.NotNull(d.Json!["fastest_minutes"]);
        var top = Assert.Single(d["top_services"].AsArray())!;
        Assert.Equal(("إثبات قيد", 2, 100), (top["name"]!.GetValue<string>(), top["count"]!.GetValue<int>(), top["percent"]!.GetValue<int>()));
        Assert.NotEmpty(d["hourly"].AsArray());
    }

    [Fact]
    public async Task S17_daily_quick_stats_and_pdf()
    {
        using var e = new Env();
        var (staff, _) = await ServeSome(e);
        var d = await e.Get("/stats/today", staff);
        Assert.Equal(new[] { "afternoon", "morning" }, d["periods"].AsObject().Select(p => p.Key).Order());
        Assert.Equal(0, d.I("expected_clear_minutes"));
        Assert.Contains("الغياب", d.S("recommendation"));   // الحضور 67% < 85%
        var pdf = await e.Get("/stats/today/export.pdf", staff);
        if (File.Exists("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"))
        {
            Assert.Equal(200, pdf.Status);
            Assert.Equal("%PDF"u8.ToArray(), pdf.Bytes[..4]);
        }
        else Assert.Equal(503, pdf.Status);   // بدون الخط: رسالة واضحة بدل خطأ
    }

    [Fact]
    public async Task S18_help_and_technical_support()
    {
        using var e = new Env();
        var staff = e.Sf("موظف أ");
        var cid = await e.Open("شباك 1", "موظف أ");
        var r = await e.Post("/support/tickets", new { category = "شاشة العرض", priority = "urgent", description = "شاشة النداء متوقفة" }, staff);
        Assert.Equal((cid, "open"), (r.I("counter_id"), r.S("status")));   // تعرّف تلقائي على الشباك
        Assert.Equal(422, (await e.Post("/support/tickets", new { category = "x", priority = "critical" }, staff)).Status);
        Assert.Equal(403, (await e.Post("/support/tickets", new { category = "شبكة" }, e.St("101"))).Status);
        Assert.Equal("resolved", (await e.Patch($"/support/tickets/{r.I("id")}?status=resolved", null, e.Sf("أدمن"))).S("status"));
        Assert.Equal("resolved", (await e.Get("/support/tickets", staff)).Arr[0]!["status"]!.GetValue<string>());
    }

    [Fact]
    public async Task S19_staff_profile_and_alert_prefs()
    {
        using var e = new Env(o => o.PeakAlertThreshold = 2);
        e.Db(db => { var s = db.Staff.Single(x => x.FullName == "موظف أ"); s.JobCode = "EMP-8042"; s.JobTitle = "موظف إداري أول"; db.SaveChanges(); });
        var staff = e.Sf("موظف أ");
        var cid = await e.Open("شباك 1", "موظف أ");
        var p = await e.Get("/profile", staff);
        Assert.Equal(("EMP-8042", "شؤون الطلاب", cid), (p.S("job_code"), p.S("department"), p["current_counter"]["id"]!.GetValue<int>()));
        foreach (var k in new[] { "sound_on_call", "transfer_alert", "peak_alert", "daily_report_email" })
            Assert.True(p["prefs"].AsObject().ContainsKey(k), k);
        Assert.Equal(422, (await e.Patch("/profile", new { prefs = new { unknown = true } }, staff)).Status);
        foreach (var code in new[] { "101", "102", "103" }) await e.Book(code, e.S1);
        Assert.Contains("peak", e.Kinds(staff: "موظف أ"));
        await e.Patch("/profile", new { prefs = new { peak_alert = false } }, staff);
        e.Db(db => { db.TicketEvents.RemoveRange(db.TicketEvents); db.Tickets.RemoveRange(db.Tickets); db.Notifications.RemoveRange(db.Notifications); db.SaveChanges(); });
        foreach (var code in new[] { "104", "105", "106" }) await e.Book(code, e.S1);
        Assert.DoesNotContain("peak", e.Kinds(staff: "موظف أ"));
    }

    [Fact]
    public async Task S20_display_screen_privacy()
    {
        using var e = new Env();
        await e.Book("101", e.S1);
        var cid = await e.Open("شباك 1", "موظف أ");
        await e.Post($"/counters/{cid}/call-next", null, e.Sf("موظف أ"));
        var d = await e.Get($"/display/departments/{e.Dept}");
        var c0 = d["counters"][0]!;
        Assert.Equal(("شباك 1", true, "A-001", "called"), (c0["name"]!.GetValue<string>(), c0["is_open"]!.GetValue<bool>(),
            c0["current"]!.GetValue<string>(), c0["status"]!.GetValue<string>()));
        Assert.DoesNotContain("طالب", d.Json!.ToJsonString());   // أرقام فقط بلا أسماء
    }
}
