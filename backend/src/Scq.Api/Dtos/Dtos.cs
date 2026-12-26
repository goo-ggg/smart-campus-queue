using System.ComponentModel.DataAnnotations;
using Scq.Api.Data;

namespace Scq.Api.Dtos;

// ------------------------------------------------------------ الحسابات
public abstract class PasswordsIn : IValidatableObject
{
    [Required, Password] public string Password { get; set; } = "";
    public string? ConfirmPassword { get; set; }
    public bool AcceptTerms { get; set; }
    public IEnumerable<ValidationResult> Validate(ValidationContext _)
    {
        if (ConfirmPassword != null && ConfirmPassword != Password) yield return new("تأكيد كلمة المرور غير مطابق");
        if (!AcceptTerms) yield return new("يجب الموافقة على شروط الاستخدام وسياسة البيانات");
    }
}

public class StudentRegisterIn : PasswordsIn
{
    [Required] public string Code { get; set; } = "";
    [Required, NationalId] public string NationalId { get; set; } = "";
    [Required(ErrorMessage = "البريد الإلكتروني مطلوب"), OptionalEmail] public string? Email { get; set; }
    public string? FullName { get; set; }
    public int? AcademicYear { get; set; }
    [MaxLength(160)] public string? Division { get; set; }
}

public class AdminResetPasswordIn
{
    [Required, NationalId] public string NationalId { get; set; } = "";
    [Required, Password] public string NewPassword { get; set; } = "";
}

public class StaffRegisterIn : PasswordsIn
{
    [Required, MinLength(5), MaxLength(200)] public string FullName { get; set; } = "";
    [Required, NationalId] public string NationalId { get; set; } = "";
    [Required, MaxLength(30)] public string JobCode { get; set; } = "";
    [Required(ErrorMessage = "البريد الإلكتروني مطلوب"), OptionalEmail] public string? Email { get; set; }
    public int? DepartmentId { get; set; }
    [MaxLength(120)] public string? JobTitle { get; set; }
}

public class StaffActivateIn
{
    [Required, NationalId] public string NationalId { get; set; } = "";
    [Required, Password] public string Password { get; set; } = "";
    [Required(ErrorMessage = "البريد الإلكتروني مطلوب"), OptionalEmail] public string? Email { get; set; }
}

public class LoginIn : IValidatableObject
{
    public string? Identifier { get; set; }
    public string? NationalId { get; set; }   // توافق مع الإصدار السابق
    [Required] public string Password { get; set; } = "";
    public bool Remember { get; set; }
    public string Ident => (Identifier ?? NationalId ?? "").Trim().ToLowerInvariant();
    public IEnumerable<ValidationResult> Validate(ValidationContext _)
    {
        if (Ident == "") yield return new("اكتب الرقم القومي أو البريد الإلكتروني");
        else if (!Ident.Contains('@') && !Nid.Valid(Ident)) yield return new("الرقم القومي يجب أن يكون 14 رقمًا");
    }
}

public record RefreshIn([Required] string RefreshToken);
public record ForgotIn([Required, NationalId] string NationalId);
public record ResetIn([Required] string Token, [Required, Password] string NewPassword);
public record ChangePasswordIn([Required] string OldPassword, [Required, Password] string NewPassword);
public record MeUpdateIn([OptionalEmail] string? Email);
public record TokenOut(string AccessToken, string RefreshToken, string TokenType = "bearer");
public record MeOut(int Id, string Role, string FullName, string? Email, string? Code, int? AcademicYear, int? DepartmentId, string? Department);

public class ProfileUpdateIn : IValidatableObject
{
    static readonly HashSet<string> Keys = new() { "near_turn", "email", "sound_on_call", "transfer_alert", "peak_alert", "daily_report_email" };
    [OptionalEmail] public string? Email { get; set; }
    [EgyptPhone] public string? Phone { get; set; }
    [MaxLength(160)] public string? Division { get; set; }
    public Dictionary<string, bool>? Prefs { get; set; }
    public IEnumerable<ValidationResult> Validate(ValidationContext _)
    {
        var bad = Prefs?.Keys.Where(k => !Keys.Contains(k)).ToList();
        if (bad is { Count: > 0 }) yield return new($"تفضيلات غير معروفة: {string.Join(", ", bad)}");
    }
}

// ------------------------------------------------------------ الكتالوج والإدارة
public record RequiredDocIn([Required, MaxLength(200)] string Name, bool IsMandatory = true,
    [RegularExpression("^(mandatory|conditional|optional)$", ErrorMessage = "درجة الإلزام: mandatory أو conditional أو optional")] string? Requirement = null,
    [RegularExpression("^(upload|data|system|approval)$", ErrorMessage = "طريقة التقديم: upload أو data أو system أو approval")] string Method = "upload",
    [MaxLength(300)] string Note = "")
{
    public RequiredDocument ToEntity()
    {
        var req = Requirement ?? (IsMandatory ? DocRules.Mandatory : DocRules.Optional);
        return new RequiredDocument { Name = Name.Trim(), Requirement = req, Method = Method, Note = Note.Trim(), IsMandatory = DocRules.MustUpload(req, Method) };
    }
}
public record RequiredDocOut(int Id, string Name, bool IsMandatory, string Requirement, string Method, string Note)
{
    public static RequiredDocOut From(RequiredDocument d) => new(d.Id, d.Name, d.IsMandatory, d.Requirement, d.Method, d.Note);
}

public class DepartmentIn
{
    [Required, MinLength(2), MaxLength(120)] public string Name { get; set; } = "";
    public bool IsActive { get; set; } = true;
    public string Location { get; set; } = "";
    public List<string> Directions { get; set; } = new();
    public string? CheckinCode { get; set; }
}
public record DepartmentOut(int Id, string Name, bool IsActive, string Location, List<string>? Directions, string? CheckinCode);

public class ServiceIn : IValidatableObject
{
    public int DepartmentId { get; set; }
    [Required, MinLength(2), MaxLength(160)] public string Name { get; set; } = "";
    public string Description { get; set; } = "";
    [RegularExpression("^[A-Z]{1,3}$", ErrorMessage = "حرف التذكرة من 1 إلى 3 حروف إنجليزية كبيرة")] public string Prefix { get; set; } = "A";
    [Range(1, 240)] public int AvgMinutes { get; set; } = 5;
    [Range(1, int.MaxValue)] public int? DailyLimit { get; set; }
    public string Category { get; set; } = "";
    [Range(0, double.MaxValue)] public double Fee { get; set; }
    public string PaymentNote { get; set; } = "";
    public List<Condition> Conditions { get; set; } = new();
    public bool IsActive { get; set; } = true;
    public List<RequiredDocIn> RequiredDocuments { get; set; } = new();
    public IEnumerable<ValidationResult> Validate(ValidationContext _)
    {
        if (Conditions.Any(c => c.Type is not ("enrolled" or "years" or "manual") || string.IsNullOrEmpty(c.Label)))
            yield return new("كل شرط يحتاج type (enrolled|years|manual) و label");
    }
}
public record ServiceOut(int Id, int DepartmentId, string Name, string Description, string Prefix, int AvgMinutes, int? DailyLimit,
    string Category, double Fee, string PaymentNote, List<Condition>? Conditions, bool IsActive, List<RequiredDocOut> RequiredDocuments)
{
    public static ServiceOut From(Service s) => new(s.Id, s.DepartmentId, s.Name, s.Description, s.Prefix, s.AvgMinutes, s.DailyLimit,
        s.Category, s.Fee, s.PaymentNote, s.Conditions, s.IsActive, s.RequiredDocuments.Select(RequiredDocOut.From).ToList());
}

public record CounterIn(int DepartmentId, [Required, MinLength(1), MaxLength(60)] string Name, List<int>? ServiceIds);
public record CounterOut(int Id, int DepartmentId, string Name, bool IsOpen, bool IsPaused, int DailyTarget, string? OperatorName,
    List<int> ServiceIds, string? CurrentTicket, int Waiting);
public record HourIn([Range(0, 6)] int Weekday, TimeOnly Opens, TimeOnly Closes);
public record HolidayIn(DateOnly Day, string Reason = "");
public record HolidayOut(int Id, DateOnly Day, string Reason);

public class StaffIn
{
    [Required] public string FullName { get; set; } = "";
    [Required, NationalId] public string NationalId { get; set; } = "";
    public string? JobCode { get; set; }
    public string? JobTitle { get; set; }
    public int? DepartmentId { get; set; }
    public string Role { get; set; } = "staff";
}
public record StaffOut(int Id, string FullName, string NidLast4, string? JobCode, int? DepartmentId, string Role, bool IsActivated,
    bool IsApproved, string? JobTitle)
{
    public static StaffOut From(Staff s) => new(s.Id, s.FullName, s.NidLast4, s.JobCode, s.DepartmentId, Json.Snake(s.Role),
        s.IsActivated, s.IsApproved, s.JobTitle);
}

// ------------------------------------------------------------ التذاكر
public record BookIn(int ServiceId, int? CounterId, DateOnly? SlotDate,
    [RegularExpression(@"^\d{2}:\d{2}$", ErrorMessage = "الوقت بصيغة HH:MM")] string? SlotTime);
public record ArriveIn(string? Code);
public record KioskBookIn([Required] string Code, [Required, NationalId] string NationalId, int ServiceId);
public record ServeIn(string? QrToken);
public record FinishIn([MaxLength(300)] string? Note);
public class TransferIn : IValidatableObject
{
    public int? ServiceId { get; set; }
    public int? CounterId { get; set; }
    public IEnumerable<ValidationResult> Validate(ValidationContext _)
    {
        if (ServiceId == null && CounterId == null) yield return new("حدد الخدمة أو الشباك");
    }
}
public record RatingIn([Range(1, 5)] int Stars, [MaxLength(1000)] string Comment = "");

public class TicketOut
{
    public int Id { get; set; }
    public string Ref { get; set; } = "";
    public string Number { get; set; } = "";
    public string Status { get; set; } = "";
    public int ServiceId { get; set; }
    public string ServiceName { get; set; } = "";
    public int DepartmentId { get; set; }
    public string? CounterName { get; set; }
    public bool Priority { get; set; }
    public string? QrToken { get; set; }
    public int? Position { get; set; }
    public double? EstimatedMinutes { get; set; }
    public int[]? EstimatedRange { get; set; }
    public DateTime? ScheduledFor { get; set; }
    public string? ValidUntil { get; set; }
    public bool Arrived { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? CalledAt { get; set; }
    public DateTime? ServingAt { get; set; }
    public DateTime? FinishedAt { get; set; }
    public bool CanRate { get; set; }
}

public class StaffTicketOut : TicketOut
{
    public string StudentName { get; set; } = "";
    public string StudentCode { get; set; } = "";
    public int AcademicYear { get; set; }
    public string EnrollmentStatus { get; set; } = "";
    public string? Division { get; set; }
    public int CallCount { get; set; }
    public DateTime? GraceDeadline { get; set; }
    public int? RequestId { get; set; }
    public int DocsCount { get; set; }
    public bool? DocsComplete { get; set; }
    public string? PaymentStatus { get; set; }
    public bool Transferred { get; set; }
}

// ------------------------------------------------------------ الطلبات
public record RequestIn(int ServiceId, [MaxLength(1000)] string Note = "", Dictionary<string, string>? Fields = null);
public record DocumentOut(int Id, int? RequiredDocumentId, string OriginalName, string ContentType, int Size, string Status,
    string? Reason, System.Text.Json.Nodes.JsonNode? Quality, DateTime UploadedAt)
{
    public static DocumentOut From(Document d) => new(d.Id, d.RequiredDocumentId, d.OriginalName, d.ContentType, d.Size, Json.Snake(d.Status),
        d.Reason, d.QualityJson == null ? null : System.Text.Json.Nodes.JsonNode.Parse(d.QualityJson), d.UploadedAt);
}
public record RequestOut(int Id, int ServiceId, string ServiceName, string Status, string Note, string StaffNote, DateTime CreatedAt,
    DateTime UpdatedAt, List<DocumentOut> Documents, List<string> MissingDocuments, double Fee, string PaymentStatus, string? PaymentRef,
    object? Ticket, string? StudentName, string? StudentCode, int? AcademicYear, Dictionary<string, string>? Fields, List<string> PendingSteps);
public record RequestStatusIn([Required] string Status, [MaxLength(1000)] string StaffNote = "");
public record DocReviewIn([Required] string Status, [MaxLength(300)] string? Reason);
public record PaymentIn([Required, RegularExpression("^(unpaid|paid_electronic|paid_cash|not_required)$", ErrorMessage = "حالة سداد غير صالحة")] string Status,
    [MaxLength(60)] string? Ref);
public record NotificationOut(int Id, string Kind, string Title, string Body, bool IsRead, DateTime CreatedAt);
public record AssistantIn([Required, MinLength(2), MaxLength(500)] string Question);
public record FeedbackIn([Required, RegularExpression("^(suggestion|complaint)$", ErrorMessage = "النوع: suggestion أو complaint")] string Kind,
    int? DepartmentId, [Required, MinLength(5), MaxLength(2000)] string Details);
public record SupportIn(int? CounterId, [Required, MinLength(2), MaxLength(60)] string Category,
    [RegularExpression("^(normal|medium|urgent)$", ErrorMessage = "الأولوية: normal أو medium أو urgent")] string Priority = "normal",
    [MaxLength(2000)] string Description = "");

public class PushKeysIn { [Required, MaxLength(200)] public string P256dh { get; set; } = ""; [Required, MaxLength(100)] public string Auth { get; set; } = ""; }
public class PushSubscribeIn { [Required, Url, MaxLength(1000)] public string Endpoint { get; set; } = ""; [Required] public PushKeysIn Keys { get; set; } = new(); }
public class PushUnsubscribeIn { [Required] public string Endpoint { get; set; } = ""; }
