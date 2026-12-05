using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scq.Api.Data;
using Scq.Api.Dtos;
using Scq.Api.Security;
using Scq.Api.Services;

namespace Scq.Api.Controllers;

/// <summary>المرحلة 3: إدارة الأقسام والخدمات والشبابيك والمواعيد والإجازات والكشوف (مشرف/أدمن).</summary>
[Route("admin"), Authorize(Roles = Roles.Managers)]
public class AdminController(AppDbContext db, Audit audit, Importer importer, Views views, SecurityService sec) : ApiController
{
    const long MaxXlsx = 5 * 1024 * 1024;

    static MemoryStream Xlsx(IFormFile f)
    {
        if (f.Length > MaxXlsx) throw new AppError(413, "الملف أكبر من 5MB");
        var ms = new MemoryStream();
        f.CopyTo(ms); ms.Position = 0;
        return ms;
    }

    static DepartmentOut D(Department d) => new(d.Id, d.Name, d.IsActive, d.Location, d.Directions, d.CheckinCode);

    // ------------------------------------------------------------ الأقسام
    [HttpGet("departments")]
    public IEnumerable<DepartmentOut> Departments() => db.Departments.OrderBy(d => d.Id).ToList().Select(D);

    [HttpPost("departments"), Authorize(Roles = Roles.Admin)]
    public IActionResult CreateDepartment(DepartmentIn b)
    {
        if (db.Departments.Any(d => d.Name == b.Name)) throw new AppError(409, "القسم موجود");
        var d = new Department { Name = b.Name, IsActive = b.IsActive, Location = b.Location, Directions = b.Directions, CheckinCode = b.CheckinCode };
        db.Departments.Add(d);
        db.SaveChanges();
        audit.Log(Me, "create", "department", d.Id, d.Name);
        db.SaveChanges();
        return StatusCode(201, D(d));
    }

    [HttpPatch("departments/{id:int}"), Authorize(Roles = Roles.Admin)]
    public DepartmentOut UpdateDepartment(int id, DepartmentIn b)
    {
        var d = Found(db.Departments.Find(id));
        d.Name = b.Name; d.IsActive = b.IsActive; d.Location = b.Location; d.Directions = b.Directions; d.CheckinCode = b.CheckinCode;
        audit.Log(Me, "update", "department", d.Id, d.Name);
        db.SaveChanges();
        return D(d);
    }

    [HttpPut("departments/{id:int}/hours")]
    public IActionResult SetHours(int id, List<HourIn> b)
    {
        var d = Found(db.Departments.Find(id));
        if (b.Any(h => h.Opens >= h.Closes)) throw new AppError(422, "وقت الفتح يجب أن يسبق وقت الإغلاق");
        db.WorkingHours.RemoveRange(d.Hours);
        d.Hours = b.Select(h => new WorkingHour { Weekday = h.Weekday, Opens = h.Opens, Closes = h.Closes }).ToList();
        audit.Log(Me, "set_hours", "department", d.Id);
        db.SaveChanges();
        return NoContent();
    }

    [HttpGet("departments/{id:int}/hours")]
    public IEnumerable<HourIn> GetHours(int id) => Found(db.Departments.Find(id)).Hours.Select(h => new HourIn(h.Weekday, h.Opens, h.Closes));

    // ------------------------------------------------------------ الخدمات
    [HttpGet("services")]
    public IEnumerable<ServiceOut> Services() => db.Services.OrderBy(s => s.Id).ToList().Select(ServiceOut.From);

    void Apply(Service s, ServiceIn b)
    {
        Found(db.Departments.Find(b.DepartmentId), "القسم غير موجود");
        s.DepartmentId = b.DepartmentId; s.Name = b.Name; s.Description = b.Description; s.Prefix = b.Prefix; s.AvgMinutes = b.AvgMinutes;
        s.DailyLimit = b.DailyLimit; s.Category = b.Category; s.Fee = b.Fee; s.PaymentNote = b.PaymentNote; s.Conditions = b.Conditions;
        s.IsActive = b.IsActive;
        db.RequiredDocuments.RemoveRange(s.RequiredDocuments);
        s.RequiredDocuments = b.RequiredDocuments.Select(d => d.ToEntity()).ToList();
    }

    [HttpPost("services")]
    public IActionResult CreateService(ServiceIn b)
    {
        var s = new Service();
        Apply(s, b);
        db.Services.Add(s);
        db.SaveChanges();
        audit.Log(Me, "create", "service", s.Id, s.Name);
        db.SaveChanges();
        return StatusCode(201, ServiceOut.From(s));
    }

    [HttpPut("services/{id:int}")]
    public ServiceOut UpdateService(int id, ServiceIn b)
    {
        var s = Found(db.Services.Find(id));
        Apply(s, b);
        audit.Log(Me, "update", "service", s.Id, s.Name);
        db.SaveChanges();
        return ServiceOut.From(s);
    }

    // ------------------------------------------------------------ الشبابيك
    [HttpGet("counters")]
    public IEnumerable<CounterOut> Counters() => db.Counters.OrderBy(c => c.Id).ToList().Select(views.Counter);

    void Apply(Counter c, CounterIn b)
    {
        Found(db.Departments.Find(b.DepartmentId), "القسم غير موجود");
        var ids = (b.ServiceIds ?? new()).Distinct().ToList();
        var svcs = db.Services.Where(s => ids.Contains(s.Id)).ToList();
        if (svcs.Count != ids.Count) throw new AppError(422, "خدمة غير موجودة");
        if (svcs.Any(s => s.DepartmentId != b.DepartmentId)) throw new AppError(422, "كل خدمات الشباك يجب أن تتبع نفس القسم");
        c.DepartmentId = b.DepartmentId; c.Name = b.Name;
        c.Services.Clear(); c.Services.AddRange(svcs);
    }

    [HttpPost("counters")]
    public IActionResult CreateCounter(CounterIn b)
    {
        var c = new Counter();
        Apply(c, b);
        db.Counters.Add(c);
        db.SaveChanges();
        audit.Log(Me, "create", "counter", c.Id, c.Name);
        db.SaveChanges();
        return StatusCode(201, views.Counter(c));
    }

    [HttpPut("counters/{id:int}")]
    public CounterOut UpdateCounter(int id, CounterIn b)
    {
        var c = Found(db.Counters.Find(id));
        Apply(c, b);
        audit.Log(Me, "update", "counter", c.Id, c.Name);
        db.SaveChanges();
        return views.Counter(c);
    }

    // ------------------------------------------------------------ الإجازات
    [HttpGet("holidays")]
    public IEnumerable<HolidayOut> Holidays() => db.Holidays.OrderBy(h => h.Day).Select(h => new HolidayOut(h.Id, h.Day, h.Reason)).ToList();

    [HttpPost("holidays")]
    public IActionResult AddHoliday(HolidayIn b)
    {
        if (db.Holidays.Any(h => h.Day == b.Day)) throw new AppError(409, "اليوم مسجّل كإجازة بالفعل");
        var h = new Holiday { Day = b.Day, Reason = b.Reason };
        db.Holidays.Add(h);
        audit.Log(Me, "create", "holiday", b.Day.ToString("yyyy-MM-dd"), b.Reason);
        db.SaveChanges();
        return StatusCode(201, new HolidayOut(h.Id, h.Day, h.Reason));
    }

    [HttpDelete("holidays/{id:int}")]
    public IActionResult DeleteHoliday(int id)
    {
        var h = Found(db.Holidays.Find(id));
        audit.Log(Me, "delete", "holiday", h.Day.ToString("yyyy-MM-dd"));
        db.Holidays.Remove(h);
        db.SaveChanges();
        return NoContent();
    }

    // ------------------------------------------------------------ الموظفين والطلاب
    [HttpGet("staff")]
    public IEnumerable<StaffOut> StaffList(bool pending = false) =>
        db.Staff.Where(s => !pending || !s.IsApproved).OrderBy(s => s.Id).ToList().Select(StaffOut.From);

    [HttpPost("staff/{id:int}/approve"), Authorize(Roles = Roles.Admin)]
    public StaffOut ApproveStaff(int id, bool approve = true)
    {
        var s = Found(db.Staff.Find(id), "الموظف غير موجود");
        var acc = db.Users.FirstOrDefault(u => u.StaffId == s.Id);
        var outp = StaffOut.From(s);
        if (approve)
        {
            s.IsApproved = s.IsActivated = true;
            if (acc != null) acc.IsActive = true;
            audit.Log(Me, "approve", "staff", s.Id);
            db.SaveChanges();
            return StaffOut.From(s);
        }
        if (acc != null) db.Users.Remove(acc);
        audit.Log(Me, "reject", "staff", s.Id);
        db.SaveChanges();
        db.Staff.Remove(s);
        db.SaveChanges();
        return outp;
    }

    [HttpPost("staff"), Authorize(Roles = Roles.Admin)]
    public IActionResult AddStaff(StaffIn b)
    {
        if (!Enum.TryParse<Role>(b.Role, true, out var role) || role == Role.Student) throw new AppError(422, "دور غير صالح");
        var h = sec.HashNid(b.NationalId);
        if (db.Staff.Any(s => s.NidHash == h)) throw new AppError(409, "الموظف موجود");
        if (b.DepartmentId.HasValue) Found(db.Departments.Find(b.DepartmentId.Value), "القسم غير موجود");
        var s = new Staff { FullName = b.FullName, NidHash = h, NidLast4 = b.NationalId.Trim()[^4..], JobCode = b.JobCode,
            DepartmentId = b.DepartmentId, Role = role, JobTitle = b.JobTitle, IsApproved = true };
        db.Staff.Add(s);
        db.SaveChanges();
        audit.Log(Me, "create", "staff", s.Id);
        db.SaveChanges();
        return StatusCode(201, StaffOut.From(s));
    }

    [HttpPost("staff/import"), Authorize(Roles = Roles.Admin)]
    public IActionResult ImportStaff(IFormFile file)
    {
        Importer.StaffResult r;
        try { r = importer.ImportStaff(Xlsx(file)); }
        catch (AppError) { throw; }
        catch (Exception) { throw new AppError(400, "ملف Excel غير صالح"); }
        audit.Log(Me, "import", "staff", detail: $"new={r.New} updated={r.Updated}");
        db.SaveChanges();
        return Ok(new { @new = r.New, updated = r.Updated, skipped_rows = r.SkippedRows });
    }

    [HttpPost("students/import"), Authorize(Roles = Roles.Admin)]
    public IActionResult ImportStudents([FromQuery] int year, IFormFile file)
    {
        if (year is < 1 or > 6) throw new AppError(422, "الفرقة من 1 إلى 6");
        Importer.StudentResult r;
        try { r = importer.ImportStudents(Xlsx(file), year); }
        catch (AppError) { throw; }
        catch (Exception) { throw new AppError(400, "ملف Excel غير صالح"); }
        audit.Log(Me, "import", "students", detail: $"year={year} new={r.New} updated={r.Updated}");
        db.SaveChanges();
        return Ok(new { @new = r.New, updated = r.Updated, skipped_codes = r.SkippedCodes });
    }

    [HttpPatch("users/{id:int}/active"), Authorize(Roles = Roles.Admin)]
    public IActionResult SetActive(int id, bool active)
    {
        var t = Found(db.Users.Find(id));
        if (t.Id == Me.Id) throw new AppError(400, "لا يمكنك تعطيل حسابك");
        t.IsActive = active;
        t.TokenVersion++;   // يطرده من كل الجلسات
        audit.Log(Me, active ? "activate" : "deactivate", "user", t.Id);
        db.SaveChanges();
        return Ok(new { id = t.Id, is_active = t.IsActive });
    }

    /// <summary>الأدمن يعيّن كلمة مرور جديدة لمستخدم نسيها (بالرقم القومي)، ويطرده من كل الجلسات.</summary>
    [HttpPost("users/reset-password"), Authorize(Roles = Roles.Admin)]
    public IActionResult ResetPassword(AdminResetPasswordIn b)
    {
        var t = db.Users.FirstOrDefault(x => x.NidHash == sec.HashNid(b.NationalId.Trim()))
            ?? throw new AppError(404, "لا يوجد حساب بهذا الرقم القومي");
        if (t.Role == Role.Admin && t.Id != Me.Id) throw new AppError(403, "لا يمكن تغيير كلمة مرور أدمن آخر");
        t.PasswordHash = SecurityService.HashPassword(b.NewPassword);
        t.FailedAttempts = 0; t.LockedUntil = null;
        if (t.Id != Me.Id) t.TokenVersion++;   // يطرد المستخدم من جلساته (إلا الأدمن نفسه)
        audit.Log(Me, "reset_password", "user", t.Id);
        db.SaveChanges();
        return Ok(new { id = t.Id, name = t.FullName, role = t.Role.ToString().ToLowerInvariant() });
    }

    [HttpGet("audit"), Authorize(Roles = Roles.Admin)]
    public IActionResult AuditLogs(int limit = 100, int offset = 0) =>
        Ok(db.AuditLogs.OrderByDescending(a => a.Id).Skip(offset).Take(Math.Min(limit, 500))
            .Select(a => new { a.Id, actor_id = a.ActorId, a.Action, a.Entity, entity_id = a.EntityId, a.Detail, a.Ip, a.At }).ToList());
}
