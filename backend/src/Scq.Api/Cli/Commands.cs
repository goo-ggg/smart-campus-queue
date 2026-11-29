using Microsoft.EntityFrameworkCore;
using Scq.Api.Data;
using Scq.Api.Security;
using Scq.Api.Services;

namespace Scq.Api.Cli;

/// <summary>أوامر سطر الأوامر (بديل سكربتات Python):
///   dotnet run -- cmd:migrate
///   dotnet run -- cmd:import-students data/year1.xlsx 1
///   dotnet run -- cmd:import-staff staff.xlsx
///   dotnet run -- cmd:seed-catalog
///   dotnet run -- cmd:seed-fake-staff 12
///   dotnet run -- cmd:train-wait-model</summary>
public static class Commands
{
    public static async Task<int> Run(IServiceProvider root, string[] args)
    {
        using var scope = root.CreateScope();
        var sp = scope.ServiceProvider;
        var db = sp.GetRequiredService<AppDbContext>();
        var cmd = args.First(a => a.StartsWith("cmd:"))[4..];
        var rest = args.SkipWhile(a => !a.StartsWith("cmd:")).Skip(1).ToArray();
        switch (cmd)
        {
            case "migrate":
                if (db.Database.IsSqlite()) db.Database.EnsureCreated(); else db.Database.Migrate();
                Console.WriteLine("قاعدة البيانات جاهزة");
                return 0;
            case "import-students":
            {
                await using var f = File.OpenRead(rest[0]);
                var r = sp.GetRequiredService<Importer>().ImportStudents(f, int.Parse(rest[1]));
                Console.WriteLine($"{rest[0]}: جديد={r.New} محدّث={r.Updated} متخطى={r.SkippedCodes.Count}");
                foreach (var c in r.SkippedCodes) Console.WriteLine($"  تخطي كود {c}: رقم قومي غير صالح");
                return 0;
            }
            case "import-staff":
            {
                await using var f = File.OpenRead(rest[0]);
                var r = sp.GetRequiredService<Importer>().ImportStaff(f);
                Console.WriteLine($"{rest[0]}: جديد={r.New} محدّث={r.Updated} متخطى={r.SkippedRows.Count}");
                return 0;
            }
            case "seed-catalog": SeedCatalog(db, sp.GetRequiredService<Importer>()); return 0;
            case "seed-fake-staff": SeedFakeStaff(db, sp.GetRequiredService<SecurityService>(), sp.GetRequiredService<Importer>(),
                rest.Length > 0 ? int.Parse(rest[0]) : 12); return 0;
            case "train-wait-model":
            {
                var rows = TrainingRows(db);
                var r = await sp.GetRequiredService<IAiClient>().TrainWait(rows);
                Console.WriteLine(r?.ToJsonString() ?? "خدمة الذكاء الاصطناعي غير متاحة");
                return 0;
            }
            default:
                Console.Error.WriteLine($"أمر غير معروف: {cmd}");
                return 1;
        }
    }

    /// <summary>بيانات تدريب موديل الانتظار بلا أي بيانات شخصية: ميزات وقت الحجز + الانتظار الفعلي.</summary>
    public static List<object> TrainingRows(AppDbContext db) =>
        db.Tickets.Where(t => t.CalledAt != null && t.AheadAtBooking != null).OrderBy(t => t.CreatedAt).ToList()
            .Select(t => (object)new
            {
                ahead = t.AheadAtBooking!.Value, open_counters = t.OpenCountersAtBooking ?? 0, avg_minutes = (double)t.Service.AvgMinutes,
                when = Clock.ToLocal(t.CreatedAt).ToString("yyyy-MM-ddTHH:mm:ss"), service_id = t.ServiceId,
                wait_minutes = (t.CalledAt!.Value - t.CreatedAt).TotalMinutes,
            }).ToList();

    record Svc(string Name, string Prefix, int Avg, string Desc, string Cat, double Fee, string[] Docs, Condition[] Conds);

    static readonly Condition Enrolled = new() { Type = "enrolled", Label = "سريان القيد الأكاديمي للعام الحالي" };
    static readonly Condition Originals = new() { Type = "manual", Label = "إحضار أصول المستندات عند الشباك" };
    const string Id = "صورة البطاقة الشخصية", Fees = "إيصال سداد الرسوم";

    /// <summary>كتالوج خدمات شؤون الطلاب (مثال واقعي من التصميم، قابل للتعديل من لوحة الأدمن).</summary>
    public static void SeedCatalog(AppDbContext db, Importer imp)
    {
        var catalog = new (string dept, string loc, Svc[] svcs)[]
        {
            ("شؤون الطلاب", "مجمع شبابيك الخدمات المركزية — الدور الأرضي", new[]
            {
                new Svc("استخراج بيان نجاح / شهادة تخرج", "A", 5, "بيان درجات أو شهادة تخرج معتمدة", "الشهادات وبيانات النجاح", 50, new[] { Id, Fees }, new[] { Enrolled }),
                new Svc("شهادة قيد موجهة لجهة رسمية", "B", 4, "إثبات قيد للجهات الخارجية والتجنيد", "إثبات القيد والتجنيد", 30, new[] { Id, Fees }, new[] { Enrolled }),
                new Svc("إجراءات تأجيل التجنيد", "C", 5, "نماذج 2 و6 جند للطلاب الذكور", "إثبات القيد والتجنيد", 0, new[] { Id, "نموذج 2 جند" }, new[] { Enrolled, Originals }),
                new Svc("استخراج أو تجديد الكارنيه", "D", 4, "كارنيه جديد أو بدل فاقد", "الكارنيهات والبطاقات", 20, new[] { Id, "صورة شخصية حديثة" }, new[] { Enrolled }),
                new Svc("طلب إخلاء طرف وتصفية حسابات", "E", 5, "للخريجين والمحوّلين", "التحويلات والتشعيب", 0, new[] { Id },
                    new[] { new Condition { Type = "years", Years = new() { 4 }, Label = "طلاب الفرقة الرابعة/الخريجون" } }),
                new Svc("استفسار عام", "Q", 3, "لم تجد المعاملة المطلوبة؟", "", 0, Array.Empty<string>(), Array.Empty<Condition>()),
            }),
            ("الخزينة", "المبنى الرئيسي — الدور الأرضي", new[]
            {
                new Svc("سداد المصروفات الدراسية", "F", 4, "دفع المصروفات", "", 0, new[] { Id }, Array.Empty<Condition>()),
                new Svc("استرداد رسوم", "G", 10, "استرداد رسوم مدفوعة", "", 0, new[] { Id, "إيصال الدفع الأصلي" }, new[] { Enrolled }),
            }),
            ("رعاية الشباب", "بجوار مكتب رعاية الشباب", new[]
            {
                new Svc("طلب دعم المصروفات وإعانة التكافل الاجتماعي", "H", 10, "دعم الطلاب غير القادرين", "", 0,
                    new[] { "بطاقة الرقم القومي", "إثبات القيد أو الكارنيه", "بيان الدخل أو المفردات" },
                    new[] { Enrolled, new Condition { Type = "manual", Label = "خلو السجل من عقوبات تأديبية" }, Originals }),
                new Svc("الاشتراك في الأنشطة", "J", 5, "أنشطة رياضية وفنية وثقافية", "", 0, new[] { Id }, Array.Empty<Condition>()),
            }),
        };
        foreach (var (dname, loc, svcs) in catalog)
        {
            var d = imp.DepartmentByName(dname)!;
            if (d.Location == "") d.Location = loc;
            if (d.Hours.Count == 0)   // الأحد-الخميس 9:00-14:00 (0 = الاثنين)
                foreach (var w in new[] { 6, 0, 1, 2, 3 }) d.Hours.Add(new WorkingHour { Weekday = w, Opens = new(9, 0), Closes = new(14, 0) });
            var created = new List<Service>();
            foreach (var s in svcs)
            {
                var e = db.Services.FirstOrDefault(x => x.DepartmentId == d.Id && x.Name == s.Name);
                if (e == null)
                {
                    e = new Service
                    {
                        DepartmentId = d.Id, Name = s.Name, Prefix = s.Prefix, AvgMinutes = s.Avg, Description = s.Desc, Category = s.Cat,
                        Fee = s.Fee, PaymentNote = s.Fee > 0 ? "إلكتروني (ميزة/فيزا) أو نقدي" : "", Conditions = s.Conds.ToList(),
                        RequiredDocuments = s.Docs.Select(x => new RequiredDocument { Name = x }).ToList(),
                    };
                    db.Services.Add(e);
                }
                created.Add(e);
            }
            db.SaveChanges();
            if (d.Counters.Count == 0)
                foreach (var i in new[] { 1, 2 }) db.Counters.Add(new Counter { DepartmentId = d.Id, Name = $"شباك {i}", Services = created.ToList() });
            db.SaveChanges();
        }
        Console.WriteLine("تم إنشاء الأقسام والخدمات والشبابيك");
    }

    /// <summary>موظفون وهميون للتجربة: الأرقام القومية وهمية (كود محافظة 99 غير موجود).</summary>
    public static void SeedFakeStaff(AppDbContext db, SecurityService sec, Importer imp, int n)
    {
        var rng = new Random(42);
        string[] first = { "محمد", "أحمد", "محمود", "منى", "هبة", "سارة", "ياسر", "هالة", "إبراهيم", "نهى", "خالد", "دعاء" };
        string[] mid = { "علي", "حسن", "السيد", "عبدالله", "مصطفى", "إبراهيم", "فتحي", "سعيد" };
        string[] last = { "الشرقاوي", "المنسي", "عبدالعال", "النجار", "الدسوقي", "البحيري", "عطية", "الجمل" };
        string[] depts = { "شؤون الطلاب", "الخزينة", "رعاية الشباب", "الدراسات العليا" };
        for (var i = 0; i < n; i++)
        {
            var nid = $"2{rng.Next(78, 100):D2}{rng.Next(1, 13):D2}{rng.Next(1, 29):D2}99{rng.Next(0, 10000):D4}{rng.Next(0, 10)}";
            if (db.Staff.Any(s => s.NidHash == sec.HashNid(nid))) continue;
            var role = i == 0 ? Role.Admin : i == 1 ? Role.Supervisor : Role.Staff;
            var d = imp.DepartmentByName(depts[i % depts.Length])!;
            db.Staff.Add(new Staff
            {
                FullName = $"{first[rng.Next(first.Length)]} {mid[rng.Next(mid.Length)]} {last[rng.Next(last.Length)]}",
                NidHash = sec.HashNid(nid), NidLast4 = nid[^4..], JobCode = $"E{1000 + i}", DepartmentId = d.Id, Role = role,
            });
            Console.WriteLine($"{Json.Snake(role),-10} {d.Name,-16} {nid}");
        }
        db.SaveChanges();
    }
}
