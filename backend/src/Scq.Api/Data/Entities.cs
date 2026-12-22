// الجداول الـ 21 (نفس أسماء نسخة Python). الرقم القومي لا يُخزَّن أبدًا: بصمة SHA-256 + آخر 4 أرقام.
namespace Scq.Api.Data;

public enum Role { Student, Staff, Supervisor, Admin }
public enum TicketStatus { Waiting, Called, Serving, Done, NoShow, Cancelled }
public enum RequestStatus { Submitted, UnderReview, NeedsChanges, Ready, Delivered, Rejected }
public enum DocStatus { Pending, Accepted, Rejected }

public static class Roles
{
    public const string Student = "student", Staff = "staff", Supervisor = "supervisor", Admin = "admin";
    public const string AnyStaff = "staff,supervisor,admin", Managers = "supervisor,admin";
    public static bool IsManager(Role r) => r is Role.Supervisor or Role.Admin;
    public static bool IsStaff(Role r) => r != Role.Student;
}

public static class TicketStates
{
    public static readonly TicketStatus[] Active = { TicketStatus.Waiting, TicketStatus.Called, TicketStatus.Serving };
}

// ---------------------------------------------------------------- الأشخاص
public class Student
{
    public int Id { get; set; }
    public string Code { get; set; } = "";                // الكود الجامعي
    public string FullName { get; set; } = "";
    public string EnrollmentStatus { get; set; } = "";    // حالة القيد
    public int AcademicYear { get; set; }                 // الفرقة
    public string NidHash { get; set; } = "";             // بصمة الرقم القومي
    public string NidLast4 { get; set; } = "";
    public DateOnly? BirthDate { get; set; }              // مستخرج من الرقم القومي وقت الاستيراد
    public string? Governorate { get; set; }
    public string? Division { get; set; }
    public string? Advisor { get; set; }
    public virtual User? User { get; set; }
}

public class Department
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public bool IsActive { get; set; } = true;
    public string Location { get; set; } = "";
    public List<string>? Directions { get; set; }
    public string? CheckinCode { get; set; }              // كود QR في الصالة لتأكيد الوصول
    public virtual List<Service> Services { get; set; } = new();
    public virtual List<Counter> Counters { get; set; } = new();
    public virtual List<WorkingHour> Hours { get; set; } = new();
}

public class Staff
{
    public int Id { get; set; }
    public string FullName { get; set; } = "";
    public string NidHash { get; set; } = "";
    public string NidLast4 { get; set; } = "";
    public string? JobCode { get; set; }
    public string? JobTitle { get; set; }
    public int? DepartmentId { get; set; }
    public virtual Department? Department { get; set; }
    public Role Role { get; set; } = Role.Staff;
    public bool IsActivated { get; set; }
    public bool IsApproved { get; set; } = true;          // false = تسجيل ذاتي ينتظر الأدمن
}

public class User
{
    public int Id { get; set; }
    public string NidHash { get; set; } = "";
    public string? Email { get; set; }
    public string PasswordHash { get; set; } = "";
    public Role Role { get; set; } = Role.Student;
    public int? StudentId { get; set; }
    public virtual Student? Student { get; set; }
    public int? StaffId { get; set; }
    public virtual Staff? StaffProfile { get; set; }
    public bool IsActive { get; set; } = true;
    public int TokenVersion { get; set; }                 // زيادته تبطل كل الجلسات
    public int FailedAttempts { get; set; }
    public DateTime? LockedUntil { get; set; }
    public string? Phone { get; set; }
    public Dictionary<string, bool>? Prefs { get; set; }  // تفضيلات التنبيهات
    public DateTime? TermsAcceptedAt { get; set; }
    public DateTime CreatedAt { get; set; } = Clock.UtcNow;

    public int? DepartmentId => StaffProfile?.DepartmentId;
    public string FullName => Student?.FullName ?? StaffProfile?.FullName ?? "";
    public bool Pref(string key, bool fallback = true) =>
        Prefs != null && Prefs.TryGetValue(key, out var v) ? v : fallback;
}

public class PasswordReset
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public string TokenHash { get; set; } = "";
    public DateTime ExpiresAt { get; set; }
    public bool Used { get; set; }
}

// ---------------------------------------------------------------- الكتالوج
public class Condition
{
    public string Type { get; set; } = "manual";          // enrolled | years | manual
    public string Label { get; set; } = "";
    public List<int>? Years { get; set; }
}

public class Service
{
    public int Id { get; set; }
    public int DepartmentId { get; set; }
    public virtual Department Department { get; set; } = null!;
    public string Name { get; set; } = "";
    public string Description { get; set; } = "";
    public string Prefix { get; set; } = "A";             // حرف التذكرة A-024
    public int AvgMinutes { get; set; } = 5;
    public int? DailyLimit { get; set; }
    public string Category { get; set; } = "";
    public double Fee { get; set; }
    public string PaymentNote { get; set; } = "";
    public List<Condition>? Conditions { get; set; }
    public bool IsActive { get; set; } = true;
    public virtual List<RequiredDocument> RequiredDocuments { get; set; } = new();
    public virtual List<Counter> Counters { get; set; } = new();
}

public class RequiredDocument
{
    public int Id { get; set; }
    public int ServiceId { get; set; }
    public string Name { get; set; } = "";
    /// <summary>يجب رفعه قبل اعتماد الطلب (= إلزامي + طريقة التقديم «رفع»).</summary>
    public bool IsMandatory { get; set; } = true;
    public string Requirement { get; set; } = DocRules.Mandatory;   // mandatory | conditional | optional
    public string Method { get; set; } = DocRules.Upload;           // upload | data | system | approval
    public string Note { get; set; } = "";                          // الشرط أو طريقة التقديم (مثل «رفع إذا طلبته الجهة»)
}

/// <summary>درجة الإلزام وطريقة التقديم (من «دليل مستندات خدمات الطالب»).</summary>
public static class DocRules
{
    public const string Mandatory = "mandatory", Conditional = "conditional", Optional = "optional";
    public const string Upload = "upload", Data = "data", System = "system", Approval = "approval";
    public static readonly string[] Requirements = { Mandatory, Conditional, Optional };
    public static readonly string[] Methods = { Upload, Data, System, Approval };
    public static bool MustUpload(string requirement, string method) => requirement == Mandatory && method == Upload;
}

public class Counter
{
    public int Id { get; set; }
    public int DepartmentId { get; set; }
    public virtual Department Department { get; set; } = null!;
    public string Name { get; set; } = "";
    public bool IsOpen { get; set; }
    public bool IsPaused { get; set; }                    // إيقاف مؤقت
    public int DailyTarget { get; set; } = 40;
    public int? OperatorId { get; set; }
    public virtual User? Operator { get; set; }
    public virtual List<Service> Services { get; set; } = new();  // جدول counter_services
}

public class WorkingHour
{
    public int Id { get; set; }
    public int DepartmentId { get; set; }
    public int Weekday { get; set; }                      // 0 = الاثنين ... 6 = الأحد (نفس Python)
    public TimeOnly Opens { get; set; }
    public TimeOnly Closes { get; set; }
}

public class Holiday
{
    public int Id { get; set; }
    public DateOnly Day { get; set; }
    public string Reason { get; set; } = "";
}

// ---------------------------------------------------------------- الطابور
public class DailySequence
{
    public int Id { get; set; }
    public int ServiceId { get; set; }
    public DateOnly Day { get; set; }
    public int Last { get; set; }
}

public class Ticket
{
    public int Id { get; set; }
    public string Number { get; set; } = "";
    public int Seq { get; set; }
    public DateOnly Day { get; set; }
    public int StudentId { get; set; }
    public virtual Student Student { get; set; } = null!;
    public int ServiceId { get; set; }
    public virtual Service Service { get; set; } = null!;
    public int? CounterId { get; set; }
    public virtual Counter? Counter { get; set; }
    public int? PreferredCounterId { get; set; }          // اختيار الطالب لشباك بعينه
    public virtual Counter? PreferredCounter { get; set; }
    public DateTime? ScheduledFor { get; set; }           // موعد مسبق (UTC)
    public int CallCount { get; set; }
    public DateTime? ArrivedAt { get; set; }
    public int? RequestId { get; set; }
    public virtual ServiceRequest? Request { get; set; }
    public TicketStatus Status { get; set; } = TicketStatus.Waiting;
    public bool Priority { get; set; }
    public string Source { get; set; } = "app";           // app | kiosk
    public string QrToken { get; set; } = "";
    public DateTime QueueKey { get; set; }                // مفتاح ترتيب الطابور
    public int RequeueCount { get; set; }
    public bool NearNotified { get; set; }
    // لقطات وقت الحجز = بيانات تدريب موديل الانتظار (بلا بيانات شخصية)
    public int? AheadAtBooking { get; set; }
    public int? OpenCountersAtBooking { get; set; }
    public double? PredictedWaitMin { get; set; }
    public DateTime CreatedAt { get; set; } = Clock.UtcNow;
    public DateTime? CalledAt { get; set; }
    public DateTime? ServingAt { get; set; }
    public DateTime? CheckedInAt { get; set; }
    public DateTime? FinishedAt { get; set; }
    public int? ServedBy { get; set; }

    public string Ref => $"SCQ-{Day.Year}-{Id:D5}";
}

public class TicketEvent
{
    public int Id { get; set; }
    public int TicketId { get; set; }
    public string Action { get; set; } = "";
    public int? ActorId { get; set; }
    public string? Note { get; set; }
    public DateTime At { get; set; } = Clock.UtcNow;
}

// ---------------------------------------------------------------- الطلبات والمستندات
public class ServiceRequest
{
    public int Id { get; set; }
    public int StudentId { get; set; }
    public virtual Student Student { get; set; } = null!;
    public int ServiceId { get; set; }
    public virtual Service Service { get; set; } = null!;
    public RequestStatus Status { get; set; } = RequestStatus.Submitted;
    public string Note { get; set; } = "";
    public string StaffNote { get; set; } = "";
    public string PaymentStatus { get; set; } = "unpaid"; // unpaid | paid_electronic | paid_cash | not_required
    public Dictionary<string, string>? Fields { get; set; }   // البيانات المكتوبة داخل الطلب (مثل «الجهة الموجهة إليها»)
    public string? PaymentRef { get; set; }
    public DateTime CreatedAt { get; set; } = Clock.UtcNow;
    public DateTime UpdatedAt { get; set; } = Clock.UtcNow;
    public virtual List<Document> Documents { get; set; } = new();
}

public class Document
{
    public int Id { get; set; }
    public int RequestId { get; set; }
    public virtual ServiceRequest Request { get; set; } = null!;
    public int? RequiredDocumentId { get; set; }
    public string OriginalName { get; set; } = "";
    public string StoredName { get; set; } = "";
    public string ContentType { get; set; } = "";
    public int Size { get; set; }
    public DocStatus Status { get; set; } = DocStatus.Pending;
    public string? Reason { get; set; }
    public string? QualityJson { get; set; }              // نتيجة فحص الجودة + القراءة الآلية (JSON)
    public DateTime UploadedAt { get; set; } = Clock.UtcNow;
}

// ---------------------------------------------------------------- إشعارات وتقييم وتدقيق
public class Notification
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public string Kind { get; set; } = "info";
    public string Title { get; set; } = "";
    public string Body { get; set; } = "";
    public bool IsRead { get; set; }
    public DateTime CreatedAt { get; set; } = Clock.UtcNow;
}

/// <summary>اشتراك متصفح في إشعارات الموبايل (Web Push).</summary>
public class PushSubscription
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public string Endpoint { get; set; } = "";
    public string P256dh { get; set; } = "";
    public string Auth { get; set; } = "";
    public DateTime CreatedAt { get; set; } = Clock.UtcNow;
}

public class Rating
{
    public int Id { get; set; }
    public int TicketId { get; set; }
    public int Stars { get; set; }
    public string Comment { get; set; } = "";
    public string? Sentiment { get; set; }
    public double? SentimentScore { get; set; }
    public List<string>? Topics { get; set; }
    public DateTime CreatedAt { get; set; } = Clock.UtcNow;
}

public class AuditLog
{
    public int Id { get; set; }
    public int? ActorId { get; set; }
    public string Action { get; set; } = "";
    public string Entity { get; set; } = "";
    public string? EntityId { get; set; }
    public string? Detail { get; set; }
    public string? Ip { get; set; }
    public DateTime At { get; set; } = Clock.UtcNow;
}

public class Feedback
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public string Kind { get; set; } = "suggestion";      // suggestion | complaint
    public int? DepartmentId { get; set; }
    public string Details { get; set; } = "";
    public string? Sentiment { get; set; }
    public List<string>? Topics { get; set; }
    public string Status { get; set; } = "new";
    public DateTime CreatedAt { get; set; } = Clock.UtcNow;
}

public class SupportTicket
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public int? CounterId { get; set; }
    public string Category { get; set; } = "";
    public string Priority { get; set; } = "normal";      // normal | medium | urgent
    public string Description { get; set; } = "";
    public string Status { get; set; } = "open";          // open | in_progress | resolved
    public DateTime CreatedAt { get; set; } = Clock.UtcNow;
}
