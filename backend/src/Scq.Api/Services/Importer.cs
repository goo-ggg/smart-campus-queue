using ClosedXML.Excel;
using Scq.Api.Data;
using Scq.Api.Security;

namespace Scq.Api.Services;

/// <summary>استيراد كشوف الطلاب والموظفين من Excel (upsert، بدون طباعة أي بيانات شخصية).</summary>
public class Importer(AppDbContext db, SecurityService sec)
{
    static readonly Dictionary<string, Role> RoleAr = new(StringComparer.OrdinalIgnoreCase)
    {
        ["موظف"] = Role.Staff, ["مشرف"] = Role.Supervisor, ["أدمن"] = Role.Admin, ["ادمن"] = Role.Admin,
        ["staff"] = Role.Staff, ["supervisor"] = Role.Supervisor, ["admin"] = Role.Admin,
    };

    static string Cell(IXLRow r, int i) => r.Cell(i).GetFormattedString().Trim();

    public record StudentResult(int New, int Updated, List<string> SkippedCodes);
    public record StaffResult(int New, int Updated, List<int> SkippedRows);

    /// <summary>الأعمدة: م | الكود | الاسم | حالة القيد | رقم البطاقة</summary>
    public StudentResult ImportStudents(Stream xlsx, int year)
    {
        using var wb = new XLWorkbook(xlsx);
        int nw = 0, upd = 0; var skipped = new List<string>();
        foreach (var r in wb.Worksheet(1).RowsUsed().Skip(1))
        {
            var (code, name, status, nid) = (Cell(r, 2), Cell(r, 3), Cell(r, 4), Cell(r, 5));
            if (code == "" || name == "") continue;
            if (!Nid.Valid(nid)) { skipped.Add(code); continue; }
            var (birth, gov) = Nid.Parse(nid);
            var s = db.Students.FirstOrDefault(x => x.Code == code);
            if (s == null) { s = new Student { Code = code }; db.Students.Add(s); nw++; } else upd++;
            s.FullName = name; s.EnrollmentStatus = status; s.AcademicYear = year;
            s.NidHash = sec.HashNid(nid); s.NidLast4 = nid[^4..]; s.BirthDate = birth; s.Governorate = gov;
        }
        db.SaveChanges();
        return new(nw, upd, skipped);
    }

    public Department? DepartmentByName(string? name)
    {
        if (string.IsNullOrWhiteSpace(name)) return null;
        name = name.Trim();
        var d = db.Departments.FirstOrDefault(x => x.Name == name);
        if (d == null) { d = new Department { Name = name }; db.Departments.Add(d); db.SaveChanges(); }
        return d;
    }

    /// <summary>الأعمدة: الاسم | الرقم القومي | الكود الوظيفي | القسم | الدور (موظف/مشرف/أدمن)</summary>
    public StaffResult ImportStaff(Stream xlsx)
    {
        using var wb = new XLWorkbook(xlsx);
        int nw = 0, upd = 0; var skipped = new List<int>();
        foreach (var r in wb.Worksheet(1).RowsUsed().Skip(1))
        {
            var (name, nid, job, dept, role) = (Cell(r, 1), Cell(r, 2), Cell(r, 3), Cell(r, 4), Cell(r, 5));
            if (name == "" || !Nid.Valid(nid)) { skipped.Add(r.RowNumber()); continue; }
            var d = DepartmentByName(dept);
            var h = sec.HashNid(nid);
            var s = db.Staff.FirstOrDefault(x => x.NidHash == h);
            if (s == null) { s = new Staff { NidHash = h, NidLast4 = nid[^4..] }; db.Staff.Add(s); nw++; } else upd++;
            s.FullName = name; s.JobCode = job == "" ? null : job; s.DepartmentId = d?.Id;
            s.Role = RoleAr.GetValueOrDefault(role, Role.Staff);
            var u = db.Users.FirstOrDefault(x => x.StaffId == s.Id && s.Id != 0);
            if (u != null) u.Role = s.Role;   // مزامنة الدور مع الحساب المفعّل
        }
        db.SaveChanges();
        return new(nw, upd, skipped);
    }
}
