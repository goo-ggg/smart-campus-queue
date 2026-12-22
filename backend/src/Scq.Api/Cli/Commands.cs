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
///   dotnet run -- cmd:train-wait-model
///   dotnet run -- cmd:vapid-keys   (مفاتيح إشعارات الموبايل)</summary>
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
            case "vapid-keys":
            {
                var k = WebPush.VapidHelper.GenerateVapidKeys();
                Console.WriteLine($"Scq__VapidPublicKey={k.PublicKey}\nScq__VapidPrivateKey={k.PrivateKey}");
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

    public record Doc(string Name, string Req, string Method, string Note);
    public record Svc(string Name, string Prefix, int Avg, string Desc, string Cat, Doc[] Docs, Condition[] Conds);

    static readonly Condition Enrolled = new() { Type = "enrolled", Label = "سريان القيد الأكاديمي للعام الحالي" };
    static readonly Condition Originals = new() { Type = "manual", Label = "إحضار الأصل عند طلبه" };
    const string M = DocRules.Mandatory, C = DocRules.Conditional, O = DocRules.Optional;
    const string U = DocRules.Upload, D = DocRules.Data, S = DocRules.System, A = DocRules.Approval;
    static readonly Doc Id = new("صورة بطاقة الرقم القومي - الوجهين", M, U, "رفع في كل معاملة");
    static readonly Doc Invoice = new("الفاتورة وإيصال السداد", M, S, "يصدرهما النظام؛ لا يرفع الطالب إيصالًا");
    static Doc[] Docs(params Doc[] d) => new[] { Id }.Concat(d).ToArray();
    static Svc Sv(string name, string prefix, int avg, string desc, string cat, Condition[] conds, params Doc[] docs) =>
        new(name, prefix, avg, desc, cat, Docs(docs), conds);

    /// <summary>كتالوج الخدمات من «دليل مستندات خدمات الطالب» (6 أقسام، 36 خدمة). الرسوم تُضبط من لوحة الأدمن.</summary>
    public static readonly (string dept, string loc, Svc[] svcs)[] Catalog =
    {
        ("شؤون الطلاب والقيود الأكاديمية", "مجمع شبابيك الخدمات المركزية — الدور الأرضي", new[]
        {
            Sv("استخراج بيان نجاح / شهادة تخرج", "SA", 5, "بيان نجاح أو شهادة تخرج معتمدة", "الشهادات", new[] { Enrolled },
                new Doc("تحديد نوع الشهادة واللغة والجهة الموجهة إليها", M, D, "بيانات داخل الطلب"),
                new Doc("مستند إضافي من الجهة الطالبة", C, U, "رفع إذا طلبته الجهة")),
            Sv("شهادة قيد", "SB", 4, "إثبات قيد موجه لجهة رسمية", "الشهادات", new[] { Enrolled },
                new Doc("تحديد الغرض والجهة الموجهة إليها", M, D, "بيانات داخل الطلب"),
                new Doc("خطاب الجهة المستفيدة", C, U, "رفع إذا كانت الشهادة موجهة لجهة بعينها")),
            Sv("استخراج أو تجديد الكارنيه الجامعي", "SC", 4, "كارنيه جديد أو تجديد أو بدل فاقد", "الكارنيهات", new[] { Enrolled },
                new Doc("صورة شخصية حديثة", M, U, "رفع عند إصدار بطاقة جديدة"),
                new Doc("صورة الكارنيه السابق", C, U, "رفع عند التجديد"),
                new Doc("إقرار فقد", C, D, "نموذج إلكتروني عند طلب بدل فاقد")),
            Sv("إجراءات تأجيل التجنيد", "SD", 5, "تأجيل التجنيد للطلاب الذكور", "التجنيد", new[] { Enrolled, Originals },
                new Doc("بطاقة ٦ جند", M, U, "رفع صورة واضحة للمراجعة"),
                new Doc("شهادة أداء الخدمة أو الإعفاء", C, U, "ترفع حسب موقف الطالب؛ يحضر الأصل عند طلبه")),
            Sv("إخلاء طرف وتصفية حسابات", "SE", 5, "للخريجين والمحوّلين", "التحويلات والتخرج", new[] { Enrolled },
                new Doc("طلب إخلاء الطرف", M, D, "بيانات وتأكيد إلكتروني"),
                new Doc("مخالصة من المكتبة أو الخزينة", C, U, "يُتحقق منها داخل النظام؛ رفعها فقط إذا تعذر الربط")),
            Sv("تعديل بيانات أو نقل قيد", "SF", 8, "تعديل البيانات أو النقل من/إلى الكلية", "التحويلات والتخرج", Array.Empty<Condition>(),
                new Doc("سبب التعديل أو النقل", M, D, "بيانات داخل الطلب"),
                new Doc("بيان حالة بالمواد والدرجات", C, U, "رفع عند النقل من كلية أخرى"),
                new Doc("إثبات الإقامة بالنطاق الجغرافي", C, U, "رفع عند النقل الذي يتطلبه؛ مثل إيصال مرافق أو صورة الثانوية")),
        }),
        ("الخزينة والمعاملات المالية", "المبنى الرئيسي — الدور الأرضي", new[]
        {
            Sv("سداد المصروفات الدراسية السنوية", "TA", 4, "سداد مصروفات العام الدراسي", "", new[] { Enrolled },
                new Doc("رقم الطالب والعام الدراسي", M, D, "بيانات من الحساب"),
                new Doc("بيان الرسوم وإيصال الدفع", M, S, "يصدرهما النظام؛ لا يرفع الطالب إيصالًا")),
            Sv("رسوم شهادات التخرج والتقديرات", "TB", 4, "سداد رسوم الشهادات والبيانات", "", new[] { Enrolled },
                new Doc("تحديد الشهادة أو البيان المطلوب", M, D, "بيانات داخل الطلب"), Invoice),
            Sv("رسوم المعادلة العلمية والتحويلات", "TC", 5, "سداد رسوم المعادلة أو التحويل", "", Array.Empty<Condition>(),
                new Doc("نوع المعادلة أو التحويل", M, D, "بيانات داخل الطلب"),
                new Doc("قرار القبول أو التحويل", C, U, "رفع إذا لم يكن مسجلًا في النظام"), Invoice),
            Sv("رسوم التدريب والتربية العملية", "TD", 4, "سداد رسوم التدريب الميداني", "", new[] { Enrolled },
                new Doc("إثبات التسجيل في التدريب", M, S, "يُجلب من النظام؛ يرفع إثبات التسجيل إذا كان خارجيًا"), Invoice),
            Sv("رسوم الدراسات العليا", "TE", 5, "سداد رسوم برامج الدراسات العليا", "", Array.Empty<Condition>(),
                new Doc("إثبات القيد أو القبول", M, S, "يُجلب من النظام؛ يرفع خطاب القبول إذا كان الملف غير مرتبط"), Invoice),
            Sv("رسوم الكارنيه أو بدل فاقد", "TF", 3, "سداد رسوم إصدار الكارنيه أو بدل الفاقد", "", new[] { Enrolled },
                new Doc("نوع الإصدار", M, D, "بيانات داخل الطلب"),
                new Doc("صورة شخصية حديثة", C, U, "رفع عند إصدار بطاقة جديدة"),
                new Doc("إقرار الفقد", C, D, "نموذج إلكتروني لبدل الفاقد"), Invoice),
        }),
        ("التسجيل والإرشاد الأكاديمي", "", new[]
        {
            Sv("اعتماد تسجيل المقررات الفصلية - حذف أو إضافة", "RA", 6, "حذف أو إضافة مقررات الفصل", "", new[] { Enrolled },
                new Doc("المقررات المطلوب تسجيلها أو حذفها", M, D, "اختيار داخل النموذج"),
                new Doc("موافقة المرشد الأكاديمي", M, A, "اعتماد إلكتروني؛ لا يرفع الطالب صورة توقيع")),
            Sv("حل مشاكل التعارض في الجداول الدراسية", "RB", 6, "حل تعارض المقررات في الجدول", "", new[] { Enrolled },
                new Doc("تحديد المقررات المتعارضة", M, D, "بيانات داخل الطلب"),
                new Doc("لقطة للجدول أو رسالة الخطأ", C, U, "رفع إذا لم يستطع النظام اكتشاف التعارض")),
            Sv("استخراج بيان درجات أو إفادة قيد أكاديمي مؤقتة", "RC", 4, "بيان درجات أو إفادة قيد مؤقتة", "", new[] { Enrolled },
                new Doc("نوع الإفادة والفصل الدراسي", M, D, "بيانات داخل الطلب؛ المستند يصدره النظام")),
            Sv("تسجيل مقرر إضافي / تجاوز العبء الدراسي", "RD", 6, "طلب تجاوز الحد الأقصى للساعات", "", new[] { Enrolled },
                new Doc("المقرر وسبب طلب التجاوز", M, D, "اختيار وبيانات داخل الطلب"),
                new Doc("موافقة المرشد والقسم", M, A, "اعتماد إلكتروني"),
                new Doc("مستند داعم للظرف الاستثنائي", C, U, "رفع عند الاستناد إلى ظرف خاص")),
            Sv("جلسة استشارة مع المرشد الأكاديمي", "RE", 10, "حجز جلسة إرشاد أكاديمي", "", new[] { Enrolled },
                new Doc("موضوع الاستشارة والوقت المناسب", M, D, "بيانات داخل الطلب")),
            Sv("تعديل المسار أو التحويل الداخلي بين الأقسام", "RF", 8, "التحويل بين الأقسام داخل الكلية", "", new[] { Enrolled },
                new Doc("المسار المطلوب وسبب التحويل", M, D, "بيانات داخل الطلب"),
                new Doc("بيان الدرجات", C, U, "يُجلب من النظام؛ يرفع إذا كان صادرًا من كلية أخرى"),
                new Doc("موافقة المرشد والقسم", M, A, "اعتماد إلكتروني")),
        }),
        ("رعاية الطلاب والأنشطة الشبابية", "بجوار مكتب رعاية الطلاب", new[]
        {
            Sv("طلب دعم التكافل الاجتماعي والمصروفات الدراسية", "YA", 10, "دعم الطلاب غير القادرين", "", new[] { Enrolled },
                new Doc("بحث اجتماعي أو استمارة التكافل", M, U, "رفع بعد استيفائه"),
                new Doc("إثبات دخل ولي الأمر", M, U, "مفردات مرتب أو معاش أو ما يعادله"),
                new Doc("مستندات الحالة أو المصروفات", C, U, "علاج، رسوم، وفاة، مرض مزمن أو غيرها حسب سبب الطلب"),
                new Doc("بطاقة ولي الأمر", C, U, "رفع إذا طلبتها لجنة التكافل")),
            Sv("استمارة الرحلات والأنشطة الطلابية", "YB", 4, "الاشتراك في الرحلات والأنشطة", "", new[] { Enrolled },
                new Doc("الرحلة أو النشاط المطلوب", M, D, "اختيار داخل النموذج"),
                new Doc("موافقة ولي الأمر", C, U, "رفع أو اعتماد إلكتروني إذا طلبها النشاط")),
            Sv("التسجيل في الأنشطة والبطولات الرياضية", "YC", 4, "الاشتراك في الفرق والبطولات", "", new[] { Enrolled },
                new Doc("نوع اللعبة أو البطولة", M, D, "اختيار داخل الطلب"),
                new Doc("شهادة لياقة طبية", C, U, "رفع إذا اشترطتها البطولة")),
            Sv("المسابقات الثقافية والفنية والمواهب", "YD", 4, "الاشتراك في المسابقات", "", new[] { Enrolled },
                new Doc("المسابقة أو مجال المشاركة", M, D, "اختيار داخل الطلب"),
                new Doc("عينة العمل أو ملف المشاركة", C, U, "رفع إذا طلبته المسابقة")),
            Sv("تنظيم الأنشطة والمبادرات الطلابية", "YE", 8, "تقديم مبادرة أو نشاط طلابي", "", new[] { Enrolled },
                new Doc("مقترح المبادرة وأهدافها", M, U, "رفع ملف أو تعبئة نموذج تفصيلي"),
                new Doc("أسماء أعضاء الفريق والمشرف", M, D, "بيانات داخل الطلب")),
            Sv("إفادة تميز رياضي أو فني", "YF", 4, "إفادة بالتميز الرياضي أو الفني", "", new[] { Enrolled },
                new Doc("شهادة مشاركة أو جائزة", M, U, "رفع نسخة من الشهادة أو خطاب الجهة المنظمة"),
                new Doc("اسم الفعالية وتاريخها", M, D, "بيانات داخل الطلب")),
        }),
        ("الدراسات العليا والبحوث", "", new[]
        {
            Sv("تسجيل الخطة البحثية أو تعديل عنوان الرسالة", "GA", 10, "تسجيل الخطة أو تعديل العنوان", "", Array.Empty<Condition>(),
                new Doc("الخطة البحثية أو طلب تغيير العنوان", M, U, "رفع ملف PDF"),
                new Doc("موافقة المشرف", M, A, "اعتماد إلكتروني أو نموذج موقع"),
                new Doc("موافقة القسم", C, U, "رفع إذا لم تكن الموافقة مسجلة إلكترونيًا")),
            Sv("استخراج إفادات القيد والدرجات والتسجيل", "GB", 5, "إفادات طلاب الدراسات العليا", "", Array.Empty<Condition>(),
                new Doc("نوع الإفادة والبرنامج", M, D, "بيانات داخل الطلب؛ المستند يصدره النظام")),
            Sv("تشكيل لجنة الحكم والمناقشة وصلاحية الرسالة", "GC", 15, "تشكيل لجنة المناقشة", "", Array.Empty<Condition>(),
                new Doc("الرسالة بصيغتها النهائية", M, U, "رفع ملف PDF"),
                new Doc("تقرير المشرف وطلب تشكيل اللجنة", M, U, "رفع النموذج المعتمد"),
                new Doc("تقرير التشابه أو إثبات النشر", C, U, "يرفع إذا اشترطته اللائحة أو القسم")),
            Sv("سداد رسوم التسجيل والإشراف / Turnitin", "GD", 5, "رسوم التسجيل والإشراف وفحص التشابه", "", Array.Empty<Condition>(),
                new Doc("نوع الرسوم وبيانات ملف الدراسات العليا", M, D, "بيانات داخل الطلب"),
                new Doc("الفاتورة وإيصال الدفع", M, S, "يصدرهما النظام؛ لا يرفع الطالب الإيصال"),
                new Doc("تقرير التشابه", C, U, "يرفع عند طلب فحص الرسالة، لا لمجرد سداد الرسوم")),
            Sv("التقديم على المنح والبعثات العلمية", "GE", 10, "التقديم على المنح والبعثات", "", Array.Empty<Condition>(),
                new Doc("نموذج التقديم", M, U, "رفع أو تعبئة نموذج المنحة"),
                new Doc("السيرة الذاتية والسجل الأكاديمي", M, U, "رفع ملفين"),
                new Doc("الخطة البحثية", C, U, "رفع إذا طلبها إعلان المنحة"),
                new Doc("خطاب التوصية أو الترشيح", C, U, "حسب شروط الإعلان")),
            Sv("تعديل بيانات الباحث أو المرفقات البحثية", "GF", 6, "تعديل بيانات أو مرفقات الباحث", "", Array.Empty<Condition>(),
                new Doc("طلب التعديل والمستند المثبت للتغيير", M, U, "رفع عند تعديل معلومة موثقة"),
                new Doc("موافقة المشرف", C, A, "إذا كان التعديل متعلقًا بالرسالة")),
        }),
        ("العيادات الطبية والتأمين الصحي", "", new[]
        {
            Sv("الكشف الطبي العام وصرف العلاج الشهري", "MA", 10, "كشف عام وصرف علاج", "", new[] { Enrolled },
                new Doc("نوع الكشف أو طلب العلاج", M, D, "بيانات داخل الطلب"),
                new Doc("البطاقة العلاجية", M, U, "رفع صورة إذا لم تكن مرتبطة بالحساب؛ وإحضارها للزيارة"),
                new Doc("وصفة أو تقرير طبي سابق", C, U, "عند طلب متابعة علاج أو صرف دواء")),
            Sv("استخراج وتجديد بطاقة التأمين الصحي", "MB", 5, "إصدار أو تجديد بطاقة التأمين", "", new[] { Enrolled },
                new Doc("صورة شخصية حديثة", M, U, "رفع عند الإصدار أو إذا لم تكن محفوظة"),
                new Doc("طلب إصدار أو تجديد", M, D, "بيانات داخل الطلب")),
            Sv("اعتماد الإجراءات المرضية والاعتذار عن الامتحانات", "MC", 8, "اعتماد العذر المرضي", "", new[] { Enrolled },
                new Doc("طلب الاعتذار", M, D, "نموذج إلكتروني"),
                new Doc("تقرير طبي رسمي", M, U, "رفع تقرير معتمد ومؤيد للحالة"),
                new Doc("مستندات العذر الاجتماعي", C, U, "ترفع إذا كان الاعتذار اجتماعيًا")),
            Sv("عيادة طب وجراحة الفم والأسنان", "MD", 15, "كشف وعلاج الأسنان", "", new[] { Enrolled },
                new Doc("طلب أو موعد الكشف", M, D, "بيانات داخل الطلب"),
                new Doc("أشعة أو تقرير سابق", O, U, "إن توفر؛ لا يمنع الحجز")),
            Sv("الكشف على العيون وصرف العلاج المناسب", "ME", 10, "كشف العيون وصرف العلاج أو النظارة", "", new[] { Enrolled },
                new Doc("طلب موعد الكشف", M, D, "بيانات داخل الطلب"),
                new Doc("قياس نظر أو تقرير طبي", C, U, "مطلوب عند طلب نظارة أو متابعة علاج")),
            Sv("إعادة الكشف أو التحويل للعيادات التخصصية", "MF", 10, "متابعة أو تحويل لعيادة تخصصية", "", new[] { Enrolled },
                new Doc("سبب إعادة الكشف أو التخصص المطلوب", M, D, "بيانات داخل الطلب"),
                new Doc("إحالة أو تقرير الكشف السابق", C, U, "يرفع إذا كانت الحالة محولة من عيادة أخرى")),
        }),
    };

    public static void SeedCatalog(AppDbContext db, Importer imp)
    {
        foreach (var (dname, loc, svcs) in Catalog)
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
                        Conditions = s.Conds.ToList(),
                        PaymentNote = s.Docs.Any(x => x.Method == S) ? "الفاتورة والإيصال يصدرهما النظام بعد تحديد الرسوم من الخزينة" : "",
                        RequiredDocuments = s.Docs.Select(x => new RequiredDocument { Name = x.Name, Requirement = x.Req, Method = x.Method,
                            Note = x.Note, IsMandatory = DocRules.MustUpload(x.Req, x.Method) }).ToList(),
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
        Console.WriteLine($"تم إنشاء {Catalog.Length} أقسام و {Catalog.Sum(c => c.svcs.Length)} خدمة والشبابيك");
    }

    /// <summary>موظفون وهميون للتجربة: الأرقام القومية وهمية (كود محافظة 99 غير موجود).</summary>
    public static void SeedFakeStaff(AppDbContext db, SecurityService sec, Importer imp, int n)
    {
        var rng = new Random(42);
        string[] first = { "محمد", "أحمد", "محمود", "منى", "هبة", "سارة", "ياسر", "هالة", "إبراهيم", "نهى", "خالد", "دعاء" };
        string[] mid = { "علي", "حسن", "السيد", "عبدالله", "مصطفى", "إبراهيم", "فتحي", "سعيد" };
        string[] last = { "الشرقاوي", "المنسي", "عبدالعال", "النجار", "الدسوقي", "البحيري", "عطية", "الجمل" };
        var depts = Catalog.Select(c => c.dept).ToArray();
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
