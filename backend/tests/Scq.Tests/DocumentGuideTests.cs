using Microsoft.Extensions.DependencyInjection;
using Scq.Api.Cli;
using Scq.Api.Data;
using Scq.Api.Services;

namespace Scq.Tests;

/// <summary>«دليل مستندات خدمات الطالب»: الكتالوج (6 أقسام، 36 خدمة)، درجة الإلزام، وطريقة التقديم.</summary>
public class DocumentGuideTests
{
    static void Seed(Env e) => e.Scoped(sp =>
    {
        Commands.SeedCatalog(sp.GetRequiredService<AppDbContext>(), sp.GetRequiredService<Importer>());
        return 0;
    });

    [Fact]
    public void Catalog_matches_the_guide_and_seeding_twice_adds_nothing()
    {
        using var e = new Env();
        Seed(e);
        Seed(e);
        var (depts, services) = e.Db(db => (Commands.Catalog.Select(c => c.dept).Count(n => db.Departments.Any(d => d.Name == n)),
            db.Services.Count(s => s.Prefix.Length == 2)));
        Assert.Equal(6, depts);
        Assert.Equal(36, services);
        e.Db(db =>
        {
            var guide = db.Services.Where(s => s.Prefix.Length == 2).ToList();
            Assert.Equal(36, guide.Select(s => s.Prefix).Distinct().Count());   // كل خدمة لها حرف تذاكر مختلف
            // صورة البطاقة إلزامية في كل معاملة، وأول مستند في كل خدمة
            Assert.All(guide, s => Assert.Equal("صورة بطاقة الرقم القومي - الوجهين", s.RequiredDocuments.OrderBy(d => d.Id).First().Name));
            var all = guide.SelectMany(s => s.RequiredDocuments).ToList();
            Assert.Contains(all, d => d.Requirement == DocRules.Optional);              // أشعة الأسنان
            Assert.Contains(all, d => d.Method == DocRules.Approval);                   // موافقة المرشد
            Assert.Contains(all, d => d.Method == DocRules.System);                     // الفاتورة يصدرها النظام
            // «يجب رفعه» = إلزامي + رفع فقط
            Assert.All(all, d => Assert.Equal(d.Requirement == DocRules.Mandatory && d.Method == DocRules.Upload, d.IsMandatory));
            Assert.Equal(2, db.Counters.Count(c => c.Department.Name == "العيادات الطبية والتأمين الصحي"));   // شباكان لكل قسم
        });
    }

    [Fact]
    public async Task Request_data_fields_conditional_docs_and_approvals()
    {
        using var e = new Env();
        Seed(e);
        var sid = e.Db(db => db.Services.Single(s => s.Name == "تسجيل مقرر إضافي / تجاوز العبء الدراسي").Id);
        var st = e.St("101");

        // الكتالوج يعرض درجة الإلزام وطريقة التقديم والشرط
        var docs = (await e.Get($"/catalog/services/{sid}"))["required_documents"].AsArray();
        Assert.Equal(new[] { "upload", "data", "approval", "upload" }, docs.Select(d => d!["method"]!.GetValue<string>()));
        Assert.Equal("conditional", docs[3]!["requirement"]!.GetValue<string>());
        Assert.Equal("رفع عند الاستناد إلى ظرف خاص", docs[3]!["note"]!.GetValue<string>());

        // البيانات الإلزامية «داخل الطلب» لازم تتكتب
        var bad = await e.Post("/requests", new { service_id = sid }, st);
        Assert.Equal(422, bad.Status);
        Assert.Equal("اكتب: المقرر وسبب طلب التجاوز", bad.S("detail"));
        var r = await e.Post("/requests", new { service_id = sid, fields = new Dictionary<string, string> { ["المقرر وسبب طلب التجاوز"] = "برمجة 2 — تخرج" } }, st);
        Assert.Equal(201, r.Status);
        Assert.Equal("برمجة 2 — تخرج", r["fields"]["المقرر وسبب طلب التجاوز"]!.GetValue<string>());

        // الناقص = الإلزامي المرفوع فقط (البطاقة)؛ والمشروط والاعتماد يظهروا للموظف كخطوات
        Assert.Equal(new[] { "صورة بطاقة الرقم القومي - الوجهين" }, r["missing_documents"].AsArray().Select(x => x!.GetValue<string>()));
        var steps = r["pending_steps"].AsArray().Select(x => x!.GetValue<string>()).ToList();
        Assert.Contains("اعتماد: موافقة المرشد والقسم", steps);
        Assert.Contains(steps, s => s.StartsWith("مشروط: مستند داعم للظرف الاستثنائي"));

        // ما يُرفعش ملف على بند «بيانات» أو «اعتماد»
        var approvalId = docs[2]!["id"]!.ToString();
        Assert.Equal(422, (await e.Upload($"/requests/{r.I("id")}/documents", Png.Make(), "x.png", st, new() { ["required_document_id"] = approvalId })).Status);
        // رفع البطاقة يكمّل الإلزامي
        var idDoc = docs[0]!["id"]!.ToString();
        await e.Upload($"/requests/{r.I("id")}/documents", Png.Make(), "id.png", st, new() { ["required_document_id"] = idDoc });
        Assert.Empty((await e.Get($"/requests/{r.I("id")}", st))["missing_documents"].AsArray());
    }

    [Fact]
    public async Task Admin_sets_requirement_and_method()
    {
        using var e = new Env();
        var s = await e.Post("/admin/services", new
        {
            department_id = e.Dept, name = "خدمة تجربة", prefix = "Z",
            required_documents = new object[]
            {
                new { name = "مستند إلزامي" },
                new { name = "مستند مشروط", requirement = "conditional", note = "رفع عند الحاجة" },
                new { name = "إيصال", requirement = "mandatory", method = "system" },
            },
        }, e.Sf("مشرف"));
        Assert.Equal(201, s.Status);
        var d = s["required_documents"].AsArray();
        Assert.Equal(new[] { true, false, false }, d.Select(x => x!["is_mandatory"]!.GetValue<bool>()));
        Assert.Equal(new[] { "mandatory", "conditional", "mandatory" }, d.Select(x => x!["requirement"]!.GetValue<string>()));
        Assert.Equal(422, (await e.Post("/admin/services", new { department_id = e.Dept, name = "خطأ", prefix = "Y",
            required_documents = new[] { new { name = "x", method = "fax" } } }, e.Sf("مشرف"))).Status);
    }
}
