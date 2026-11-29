using Scq.Api.Data;

namespace Scq.Tests;

/// <summary>تكامل C# ↔ خدمة Python الحقيقية (AI-1..AI-6). تعمل لو SCQ_TEST_AI_URL مضبوط
/// (مثلًا http://localhost:8001)، وإلا تُتخطى. المستندات التجريبية ببيانات وهمية من ai/tests/fixtures.</summary>
public class AiIntegrationTests
{
    static Env New()
    {
        Skip.If(Env.AiUrl == null, "شغّل خدمة الذكاء الاصطناعي واضبط SCQ_TEST_AI_URL");
        return new Env(realAi: true);
    }

    static byte[] Fixture(string name)
    {
        var d = new DirectoryInfo(AppContext.BaseDirectory);
        while (d != null && !Directory.Exists(Path.Combine(d.FullName, "ai", "tests", "fixtures"))) d = d.Parent;
        Skip.If(d == null, "مجلد ai/tests/fixtures غير موجود");
        return File.ReadAllBytes(Path.Combine(d!.FullName, "ai", "tests", "fixtures", name));
    }

    [SkippableFact]
    public async Task Assistant_answers_arabic_questions()
    {
        using var e = New();
        var r = await e.Post("/ai/assistant", new { question = "ايه الورق المطلوب لأثبات القيد؟" });
        Assert.Equal("إثبات قيد", r["matched"]["name"]!.GetValue<string>());
        Assert.Contains("صورة البطاقة", r.S("answer"));
        r = await e.Post("/ai/assistant", new { question = "فاتني الدور اعمل ايه" });
        Assert.Equal("faq", r["matched"]["type"]!.GetValue<string>());
        Assert.Contains("آخر الطابور", r.S("answer"));
        r = await e.Post("/ai/assistant", new { question = "كم سعر البيتزا" });
        Assert.Null(r.Json!["matched"]);
    }

    [SkippableFact]
    public async Task Sentiment_on_rating_and_feedback()
    {
        using var e = New();
        var staff = e.Sf("موظف أ");
        await e.Book("101", e.S1);
        var cid = await e.Open("شباك 1", "موظف أ");
        var t = await e.Post($"/counters/{cid}/call-next", null, staff);
        await e.Post($"/tickets/{t.I("id")}/serve", new { }, staff);
        await e.Post($"/tickets/{t.I("id")}/finish", new { }, staff);
        var r = await e.Post($"/tickets/{t.I("id")}/rating", new { stars = 2, comment = "الانتظار كان طويل والموظف مش متعاون" }, e.St("101"));
        Assert.Equal("negative", r.S("sentiment"));
        Assert.Contains("الانتظار", r["topics"].AsArray().Select(x => x!.GetValue<string>()));
        Assert.Contains("الموظف", r["topics"].AsArray().Select(x => x!.GetValue<string>()));
        await e.Post("/feedback", new { kind = "complaint", department_id = e.Dept, details = "الزحمة وحشة جدا والانتظار طويل" }, e.St("102"));
        var fb = (await e.Get("/feedback", e.Sf("مشرف"))).Arr[0]!;
        Assert.Equal("negative", fb["sentiment"]!.GetValue<string>());
        Assert.Contains("الانتظار", fb["topics"]!.AsArray().Select(x => x!.GetValue<string>()));
    }

    [SkippableFact]
    public async Task Forecast_from_history()
    {
        using var e = New();
        AdminRequestsTests.History(e);
        var fc = await e.Get($"/ai/forecast?department_id={e.Dept}&weeks=4", e.Sf("مشرف"));
        Assert.Equal(200, fc.Status);
        Assert.Equal(40, fc.I("history_tickets"));
        Assert.Equal(5.0, fc["avg_service_minutes"].GetValue<double>());
        Assert.Equal(10.0, fc["days"][0]!["expected_total"]!.GetValue<double>());
        Assert.True(fc["days"][0]!["hours"]![0]!["recommended_counters"]!.GetValue<int>() >= 1);
    }

    [SkippableFact]
    public async Task Wait_estimate_rule_when_empty_and_train_endpoint()
    {
        using var e = New();
        Assert.Equal("rule", (await e.Get($"/ai/wait-estimate?service_id={e.S1}")).S("method"));   // طابور فاضي = 0 بدون نموذج
        await e.Book("101", e.S1);
        await e.Book("102", e.S1);
        var w = await e.Get($"/ai/wait-estimate?service_id={e.S1}");
        Assert.Contains(w.S("method"), new[] { "ml", "rule" });   // ml لو الخدمة عندها نموذج متدرب
        var r = await e.Post("/ai/wait-model/train", null, e.Sf("أدمن"));
        Assert.False(r["trained"].GetValue<bool>());   // بيانات حقيقية غير كافية بعد
    }

    [SkippableFact]
    public async Task Blurry_document_is_flagged()
    {
        using var e = New();
        var st = e.St("101");
        var rid = (await e.Post("/requests", new { service_id = e.S1 }, st)).I("id");
        var bad = await e.Upload($"/requests/{rid}/documents", Png.Make(sharp: false), "id.png", st);
        Assert.False(bad["quality"]["ok"]!.GetValue<bool>());
        Assert.Contains("الصورة غير واضحة (مهزوزة)", bad["quality"]["issues"]!.AsArray().Select(x => x!.GetValue<string>()));
        var good = await e.Upload($"/requests/{rid}/documents", Png.Make(), "id.png", st);
        Assert.True(good["quality"]["ok"]!.GetValue<bool>());
    }

    /// <summary>OCR: البطاقة تطابق صاحبها فقط، والرقم المقروء لا يُخزَّن ولا يُرجع، والتدقيق الاستباقي ينبّه الموظف.</summary>
    [SkippableFact]
    public async Task Ocr_id_card_matches_owner_only_and_never_leaks_nid()
    {
        using var e = New();
        var img = Fixture("id_clean.jpg");
        e.Db(db =>
        {
            var st = new Student { Code = "777", FullName = "طالب البطاقة", AcademicYear = 1, NidHash = e.Sec.HashNid("30503131285319"), NidLast4 = "5319" };
            db.Students.Add(st);
            db.SaveChanges();
        });
        var rd = e.Db(db => db.RequiredDocuments.Single(x => x.ServiceId == e.S1 && x.Name == "صورة البطاقة").Id).ToString();
        foreach (var (code, expect) in new[] { ("777", "match"), ("101", "mismatch") })
        {
            var h = e.St(code);
            var rid = (await e.Post("/requests", new { service_id = e.S1 }, h)).I("id");
            var d = await e.Upload($"/requests/{rid}/documents", img, "id.jpg", h, new() { ["required_document_id"] = rd });
            Assert.Equal(expect, d["quality"]["ocr"]!["national_id"]!["status"]!.GetValue<string>());
            Assert.DoesNotContain("30503131285319", d.Json!.ToJsonString());
        }
        Assert.DoesNotContain("30503131285319", string.Join("|", e.Db(db => db.Documents.Select(x => x.QualityJson).ToList())));
        var t = await e.Book("101", e.S1);
        var cid = await e.Open("شباك 1", "موظف أ");
        var up = (await e.Get($"/requests/upcoming?counter_id={cid}", e.Sf("موظف أ"))).Arr[0]!;
        Assert.Equal(t.S("number"), up["ticket"]!.GetValue<string>());
        Assert.Contains(up["issues"]!.AsArray(), i => i!.GetValue<string>().Contains("لا يطابق بيانات الطالب"));
    }

    [SkippableFact]
    public async Task Ocr_receipt_amount_checked_against_fee()
    {
        using var e = New();
        e.Db(db => { db.Services.Find(e.S1)!.Fee = 350; db.Services.Find(e.S1)!.RequiredDocuments.Add(new RequiredDocument { Name = "إيصال سداد الرسوم" }); db.SaveChanges(); });
        var rd = e.Db(db => db.RequiredDocuments.Single(x => x.Name == "إيصال سداد الرسوم").Id).ToString();
        var st = e.St("101");
        var rid = (await e.Post("/requests", new { service_id = e.S1 }, st)).I("id");
        var d = await e.Upload($"/requests/{rid}/documents", Fixture("receipt_phone.jpg"), "r.jpg", st, new() { ["required_document_id"] = rd });
        var rc = d["quality"]["ocr"]!["receipt"]!;
        Assert.Equal("1621911", rc["reference"]!.GetValue<string>());
        Assert.True(rc["amount_matches_fee"]!.GetValue<bool>());
    }
}
