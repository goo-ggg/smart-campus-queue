using Microsoft.Extensions.Configuration;
using Scq.Api.Data;
using Scq.Api.Services;
using Scq.Api.Cli;
using Scq.Api.Security;

namespace Scq.Api;

/// <summary>
/// تجهيز تلقائي عند أول تشغيل (للاستضافة بلا ترمنال): Scq__AutoSeed=true.
/// لو القاعدة فاضية: يُنشئ الأقسام والخدمات. ولو أُعطي Scq__BootstrapAdminNid و Scq__BootstrapAdminPassword
/// ولا يوجد أدمن: يُنشئ أول حساب أدمن (والرقم القومي يُخزَّن بصمة فقط كأي حساب).
/// آمن للتكرار: لا يغيّر شيئًا موجودًا.
/// </summary>
public static class Bootstrap
{
    public static void Run(IServiceProvider sp, IConfiguration cfg)
    {
        if (!cfg.GetValue("Scq:AutoSeed", false)) return;
        using var scope = sp.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var sec = scope.ServiceProvider.GetRequiredService<SecurityService>();
        var log = scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("Bootstrap");

        if (!db.Departments.Any())
        {
            Commands.SeedCatalog(db, scope.ServiceProvider.GetRequiredService<Importer>());
            db.SaveChanges();
            log.LogInformation("تم تجهيز الأقسام والخدمات");
        }

        var nid = cfg["Scq:BootstrapAdminNid"]?.Trim();
        var pw = cfg["Scq:BootstrapAdminPassword"];
        if (string.IsNullOrEmpty(nid) || string.IsNullOrEmpty(pw) || db.Users.Any(u => u.Role == Role.Admin)) return;
        if (!Nid.Valid(nid)) { log.LogError("Scq__BootstrapAdminNid لازم يكون 14 رقم"); return; }
        if (pw.Length < 8) { log.LogError("Scq__BootstrapAdminPassword لازم يكون 8 أحرف على الأقل"); return; }
        var hash = sec.HashNid(nid);
        if (db.Users.Any(u => u.NidHash == hash)) { log.LogError("الرقم القومي للأدمن مستخدم لحساب آخر"); return; }
        var staff = new Staff
        {
            FullName = cfg["Scq:BootstrapAdminName"] ?? "مدير النظام", NidHash = hash, NidLast4 = nid[^4..],
            JobCode = "ADMIN-1", JobTitle = "مدير النظام", Role = Role.Admin, IsActivated = true, IsApproved = true,
        };
        db.Staff.Add(staff);
        db.SaveChanges();
        db.Users.Add(new User
        {
            NidHash = hash, Email = cfg["Scq:BootstrapAdminEmail"], PasswordHash = SecurityService.HashPassword(pw),
            Role = Role.Admin, StaffId = staff.Id, StaffProfile = staff, IsActive = true, TermsAcceptedAt = Clock.UtcNow,
        });
        db.SaveChanges();
        log.LogInformation("تم إنشاء حساب الأدمن الأول");
    }
}
