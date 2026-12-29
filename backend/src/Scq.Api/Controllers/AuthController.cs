using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Scq.Api.Data;
using Scq.Api.Dtos;
using Scq.Api.Security;
using Scq.Api.Services;

namespace Scq.Api.Controllers;

/// <summary>المرحلة 2: التسجيل والدخول والجلسات واستعادة كلمة المرور.</summary>
[Route("auth")]
public class AuthController(AppDbContext db, SecurityService sec, Audit audit, Mailer mailer, Outbox outbox, Dispatcher dispatcher, IOptions<ScqOptions> opt) : ApiController
{
    const int MaxAttempts = 5, LockMinutes = 15;

    TokenOut Tokens(User u, bool remember = false) => new(sec.MakeToken(u, "access"), sec.MakeToken(u, "refresh", remember));

    void EmailFree(string? email, int? meId = null)
    {
        if (email == null) return;
        var other = db.Users.FirstOrDefault(x => x.Email == email);
        if (other != null && other.Id != meId) throw new AppError(409, "البريد مستخدم");
    }

    /// <summary>رسالة تأكيد التسجيل، تُرسل في الخلفية بعد الحفظ حتى لا يتأخر الرد.</summary>
    void MailRegistered(string? email, string name, bool pending = false)
    {
        if (email == null) return;
        outbox.Emails.Add((email, pending ? "تم استلام طلب التسجيل" : "تم إنشاء حسابك بنجاح", pending
            ? $"أهلًا {name}،\nوصلنا طلب إنشاء حسابك في Smart Campus Queue، وسيُفعَّل بعد اعتماد الإدارة."
            : $"أهلًا {name}،\nتم إنشاء حسابك في Smart Campus Queue بنجاح. سجّل الدخول بالرقم القومي وكلمة المرور التي اخترتها:\n{opt.Value.FrontendUrl}"));
        dispatcher.Flush();
    }

    [HttpPost("student/register")]
    public IActionResult StudentRegister(StudentRegisterIn b)
    {
        var nid = sec.HashNid(b.NationalId);
        var st = db.Students.FirstOrDefault(x => x.Code == b.Code.Trim());
        if (st == null || st.NidHash != nid) throw new AppError(400, "البيانات غير مطابقة لكشف الكلية");   // رسالة واحدة لا تكشف وجود الكود
        if (b.AcademicYear.HasValue && b.AcademicYear != st.AcademicYear) throw new AppError(400, "الفرقة الدراسية لا تطابق كشف الكلية");
        if (st.User != null || db.Users.Any(x => x.NidHash == nid)) throw new AppError(409, "يوجد حساب بالفعل لهذا الطالب");
        var email = Norm.Email(b.Email);
        EmailFree(email);
        if (!string.IsNullOrWhiteSpace(b.Division)) st.Division = b.Division.Trim();
        var u = new User { NidHash = nid, Email = email, PasswordHash = SecurityService.HashPassword(b.Password), Role = Role.Student,
            StudentId = st.Id, Student = st, TermsAcceptedAt = Clock.UtcNow };
        db.Users.Add(u);
        db.SaveChanges();
        audit.Log(u, "register", "user", u.Id);
        db.SaveChanges();
        MailRegistered(email, st.FullName);
        return StatusCode(201, Tokens(u));
    }

    [HttpPost("staff/activate")]
    public IActionResult StaffActivate(StaffActivateIn b)
    {
        var nid = sec.HashNid(b.NationalId);
        var sf = db.Staff.FirstOrDefault(x => x.NidHash == nid) ?? throw new AppError(400, "الرقم القومي غير موجود في كشف الموظفين");
        if (sf.IsActivated || db.Users.Any(x => x.NidHash == nid)) throw new AppError(409, "الحساب مفعّل بالفعل");
        var email = Norm.Email(b.Email);
        EmailFree(email);
        var u = new User { NidHash = nid, Email = email, PasswordHash = SecurityService.HashPassword(b.Password), Role = sf.Role,
            StaffId = sf.Id, StaffProfile = sf };
        sf.IsActivated = true;
        db.Users.Add(u);
        db.SaveChanges();
        audit.Log(u, "activate", "user", u.Id);
        db.SaveChanges();
        MailRegistered(email, sf.FullName);
        return StatusCode(201, Tokens(u));
    }

    /// <summary>شاشة «إنشاء حساب موظف»: من الكشف يُفعَّل فورًا، ومن خارجه طلب ينتظر اعتماد الأدمن.</summary>
    [HttpPost("staff/register")]
    public IActionResult StaffRegister(StaffRegisterIn b)
    {
        var nid = sec.HashNid(b.NationalId);
        if (db.Users.Any(x => x.NidHash == nid)) throw new AppError(409, "يوجد حساب بهذا الرقم القومي");
        var email = Norm.Email(b.Email);
        EmailFree(email);
        var sf = db.Staff.FirstOrDefault(x => x.NidHash == nid);
        if (sf?.JobCode != null && sf.JobCode != b.JobCode.Trim()) throw new AppError(400, "الكود الوظيفي لا يطابق كشف الموظفين");
        var pending = sf == null;
        if (pending)
        {
            sf = new Staff { FullName = b.FullName.Trim(), NidHash = nid, NidLast4 = b.NationalId.Trim()[^4..], JobCode = b.JobCode.Trim(),
                DepartmentId = b.DepartmentId, JobTitle = b.JobTitle, Role = Role.Staff, IsApproved = false };
            db.Staff.Add(sf);
            db.SaveChanges();
        }
        else if (b.JobTitle != null) sf!.JobTitle = b.JobTitle;
        var u = new User { NidHash = nid, Email = email, PasswordHash = SecurityService.HashPassword(b.Password), Role = sf!.Role,
            StaffId = sf.Id, StaffProfile = sf, IsActive = !pending, TermsAcceptedAt = Clock.UtcNow };
        sf.IsActivated = !pending;
        db.Users.Add(u);
        db.SaveChanges();
        audit.Log(u, pending ? "staff_register_pending" : "activate", "user", u.Id);
        db.SaveChanges();
        MailRegistered(email, sf.FullName, pending);
        if (pending) return StatusCode(201, new { status = "pending_approval", detail = "تم إرسال طلبك، وسيُفعَّل الحساب بعد اعتماد الإدارة" });
        var t = Tokens(u);
        return StatusCode(201, new { status = "active", access_token = t.AccessToken, refresh_token = t.RefreshToken, token_type = t.TokenType });
    }

    [HttpPost("login")]
    public IActionResult Login(LoginIn b)
    {
        var ident = b.Ident;
        var u = ident.Contains('@') ? db.Users.FirstOrDefault(x => x.Email == ident) : db.Users.FirstOrDefault(x => x.NidHash == sec.HashNid(ident));
        var bad = new AppError(401, "بيانات الدخول غير صحيحة");
        if (u == null) throw bad;
        if (!u.IsActive)
        {
            if (u.StaffProfile is { IsApproved: false } && SecurityService.VerifyPassword(b.Password, u.PasswordHash))
                throw new AppError(403, "حسابك في انتظار اعتماد الإدارة");
            throw bad;
        }
        if (u.LockedUntil > Clock.UtcNow) throw new AppError(429, "تم قفل الحساب مؤقتًا بسبب محاولات خاطئة، حاول بعد 15 دقيقة");
        if (!SecurityService.VerifyPassword(b.Password, u.PasswordHash))
        {
            u.FailedAttempts++;
            if (u.FailedAttempts >= MaxAttempts)
            {
                u.LockedUntil = Clock.UtcNow.AddMinutes(LockMinutes); u.FailedAttempts = 0;
                audit.Log(u, "locked", "user", u.Id);
            }
            db.SaveChanges();
            throw bad;
        }
        u.FailedAttempts = 0; u.LockedUntil = null;
        audit.Log(u, "login", "user", u.Id);
        db.SaveChanges();
        return Ok(Tokens(u, b.Remember));
    }

    [HttpPost("refresh")]
    public IActionResult Refresh(RefreshIn b)
    {
        var p = sec.Read(b.RefreshToken, "refresh") ?? throw new AppError(401, "رمز التجديد غير صالح");
        var u = db.Users.Find(int.Parse(p.FindFirst("sub")!.Value));
        if (u == null || !u.IsActive || p.FindFirst("ver")?.Value != u.TokenVersion.ToString()) throw new AppError(401, "رمز التجديد غير صالح");
        return Ok(Tokens(u, p.FindFirst("rem")?.Value == "1"));
    }

    /// <summary>يبطل كل جلسات المستخدم (access + refresh).</summary>
    [Authorize, HttpPost("logout")]
    public IActionResult Logout()
    {
        Me.TokenVersion++;
        db.SaveChanges();
        return NoContent();
    }

    MeOut MeOut(User u) => new(u.Id, Json.Snake(u.Role), u.FullName, u.Email, u.Student?.Code, u.Student?.AcademicYear,
        u.Student == null ? u.StaffProfile?.DepartmentId : null, u.Student == null ? u.StaffProfile?.Department?.Name : null);

    [Authorize, HttpGet("me")]
    public MeOut GetMe() => MeOut(Me);

    [Authorize, HttpPatch("me")]
    public MeOut UpdateMe(MeUpdateIn b)
    {
        var email = Norm.Email(b.Email);
        EmailFree(email, Me.Id);
        Me.Email = email;
        db.SaveChanges();
        return MeOut(Me);
    }

    [Authorize, HttpPost("password/change")]
    public IActionResult ChangePassword(ChangePasswordIn b)
    {
        if (!SecurityService.VerifyPassword(b.OldPassword, Me.PasswordHash)) throw new AppError(400, "كلمة المرور الحالية غير صحيحة");
        Me.PasswordHash = SecurityService.HashPassword(b.NewPassword);
        Me.TokenVersion++;
        db.SaveChanges();
        return NoContent();
    }

    /// <summary>نفس الرد دائمًا (لا يكشف وجود الحساب). الرابط يُرسل على البريد المسجّل.</summary>
    [HttpPost("password/forgot")]
    public async Task<IActionResult> Forgot(ForgotIn b)
    {
        var u = db.Users.FirstOrDefault(x => x.NidHash == sec.HashNid(b.NationalId));
        if (u is { IsActive: true, Email: not null })
        {
            var (raw, hash) = SecurityService.NewResetToken();
            db.PasswordResets.Add(new PasswordReset { UserId = u.Id, TokenHash = hash, ExpiresAt = Clock.UtcNow.AddMinutes(30) });
            db.SaveChanges();
            var link = $"{opt.Value.FrontendUrl}/reset-password?token={raw}";
            await mailer.Send(u.Email, "استعادة كلمة المرور", $"لإعادة تعيين كلمة المرور افتح الرابط (صالح 30 دقيقة):\n{link}");
        }
        return StatusCode(202, new { detail = "لو الحساب موجود وله بريد مسجّل، سيصلك رابط الاستعادة" });
    }

    [HttpPost("password/reset")]
    public IActionResult Reset(ResetIn b)
    {
        var h = SecurityService.Sha256(b.Token);
        var pr = db.PasswordResets.FirstOrDefault(x => x.TokenHash == h);
        if (pr == null || pr.Used || pr.ExpiresAt < Clock.UtcNow) throw new AppError(400, "الرابط غير صالح أو منتهي");
        var u = db.Users.Find(pr.UserId)!;
        u.PasswordHash = SecurityService.HashPassword(b.NewPassword);
        u.TokenVersion++; u.FailedAttempts = 0; u.LockedUntil = null;
        pr.Used = true;
        db.SaveChanges();
        return NoContent();
    }
}
