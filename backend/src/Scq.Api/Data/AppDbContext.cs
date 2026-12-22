using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace Scq.Api.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<Student> Students => Set<Student>();
    public DbSet<Department> Departments => Set<Department>();
    public DbSet<Staff> Staff => Set<Staff>();
    public DbSet<User> Users => Set<User>();
    public DbSet<PasswordReset> PasswordResets => Set<PasswordReset>();
    public DbSet<Service> Services => Set<Service>();
    public DbSet<RequiredDocument> RequiredDocuments => Set<RequiredDocument>();
    public DbSet<Counter> Counters => Set<Counter>();
    public DbSet<WorkingHour> WorkingHours => Set<WorkingHour>();
    public DbSet<Holiday> Holidays => Set<Holiday>();
    public DbSet<DailySequence> DailySequences => Set<DailySequence>();
    public DbSet<Ticket> Tickets => Set<Ticket>();
    public DbSet<TicketEvent> TicketEvents => Set<TicketEvent>();
    public DbSet<ServiceRequest> ServiceRequests => Set<ServiceRequest>();
    public DbSet<Document> Documents => Set<Document>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<Rating> Ratings => Set<Rating>();
    public DbSet<PushSubscription> PushSubscriptions => Set<PushSubscription>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<Feedback> Feedback => Set<Feedback>();
    public DbSet<SupportTicket> SupportTickets => Set<SupportTicket>();

    static string Snake(string s)
    {
        var b = new StringBuilder();
        for (int i = 0; i < s.Length; i++)
        {
            if (char.IsUpper(s[i]) && i > 0) b.Append('_');
            b.Append(char.ToLowerInvariant(s[i]));
        }
        return b.ToString();
    }

    static ValueConverter<T, string> EnumConv<T>() where T : struct, Enum =>
        new(v => Snake(v.ToString()), v => Enum.Parse<T>(v.Replace("_", ""), true));

    static (ValueConverter<T?, string?>, ValueComparer<T?>) Json<T>() where T : class
    {
        var conv = new ValueConverter<T?, string?>(
            v => v == null ? null : JsonSerializer.Serialize(v, (JsonSerializerOptions?)null),
            v => v == null ? null : JsonSerializer.Deserialize<T>(v, (JsonSerializerOptions?)null));
        var cmp = new ValueComparer<T?>(
            (a, b) => JsonSerializer.Serialize(a, (JsonSerializerOptions?)null) == JsonSerializer.Serialize(b, (JsonSerializerOptions?)null),
            v => v == null ? 0 : JsonSerializer.Serialize(v, (JsonSerializerOptions?)null).GetHashCode(),
            v => v == null ? null : JsonSerializer.Deserialize<T>(JsonSerializer.Serialize(v, (JsonSerializerOptions?)null), (JsonSerializerOptions?)null));
        return (conv, cmp);
    }

    protected override void OnModelCreating(ModelBuilder m)
    {
        m.Entity<Student>().ToTable("students").HasIndex(x => x.Code).IsUnique();
        m.Entity<Student>().HasIndex(x => x.NidHash);
        m.Entity<Department>().ToTable("departments").HasIndex(x => x.Name).IsUnique();
        m.Entity<Staff>().ToTable("staff").HasIndex(x => x.NidHash).IsUnique();
        m.Entity<User>().ToTable("users").HasIndex(x => x.NidHash).IsUnique();
        m.Entity<User>().HasIndex(x => x.Email).IsUnique();
        m.Entity<User>().HasIndex(x => x.StudentId).IsUnique();
        m.Entity<User>().HasIndex(x => x.StaffId).IsUnique();
        m.Entity<User>().HasOne(x => x.Student).WithOne(s => s.User).HasForeignKey<User>(x => x.StudentId);
        m.Entity<User>().HasOne(x => x.StaffProfile).WithMany().HasForeignKey(x => x.StaffId);
        m.Entity<User>().Ignore(x => x.DepartmentId).Ignore(x => x.FullName);
        m.Entity<PasswordReset>().ToTable("password_resets").HasIndex(x => x.TokenHash).IsUnique();
        m.Entity<PushSubscription>().ToTable("push_subscriptions").HasIndex(x => x.Endpoint).IsUnique();
        m.Entity<PushSubscription>().HasIndex(x => x.UserId);
        m.Entity<Service>().ToTable("services");
        m.Entity<Service>().HasMany(x => x.RequiredDocuments).WithOne().HasForeignKey(x => x.ServiceId).OnDelete(DeleteBehavior.Cascade);
        m.Entity<RequiredDocument>().ToTable("required_documents");
        m.Entity<Counter>().ToTable("counters");
        m.Entity<Counter>().HasMany(x => x.Services).WithMany(s => s.Counters).UsingEntity("counter_services");
        m.Entity<Counter>().HasOne(x => x.Operator).WithMany().HasForeignKey(x => x.OperatorId);
        m.Entity<Department>().HasMany(x => x.Hours).WithOne().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.Cascade);
        m.Entity<WorkingHour>().ToTable("working_hours");
        m.Entity<Holiday>().ToTable("holidays").HasIndex(x => x.Day).IsUnique();
        m.Entity<DailySequence>().ToTable("daily_sequences").HasIndex(x => new { x.ServiceId, x.Day }).IsUnique();
        var t = m.Entity<Ticket>().ToTable("tickets");
        t.Ignore(x => x.Ref);
        t.HasOne(x => x.Counter).WithMany().HasForeignKey(x => x.CounterId);
        t.HasOne(x => x.PreferredCounter).WithMany().HasForeignKey(x => x.PreferredCounterId);
        t.HasIndex(x => x.QrToken).IsUnique();
        t.HasIndex(x => new { x.Day, x.Status, x.ServiceId });
        // تذكرة نشطة واحدة فقط لكل طالب — مضمونة على مستوى قاعدة البيانات
        t.HasIndex(x => x.StudentId).IsUnique().HasDatabaseName("uq_student_active_ticket")
         .HasFilter("status IN ('waiting','called','serving')");
        m.Entity<TicketEvent>().ToTable("ticket_events").HasIndex(x => x.TicketId);
        m.Entity<ServiceRequest>().ToTable("service_requests");
        m.Entity<ServiceRequest>().HasMany(x => x.Documents).WithOne(d => d.Request).HasForeignKey(d => d.RequestId).OnDelete(DeleteBehavior.Cascade);
        m.Entity<Document>().ToTable("documents").HasIndex(x => x.StoredName).IsUnique();
        m.Entity<Notification>().ToTable("notifications").HasIndex(x => x.UserId);
        m.Entity<Rating>().ToTable("ratings").HasIndex(x => x.TicketId).IsUnique();
        m.Entity<AuditLog>().ToTable("audit_logs").HasIndex(x => x.At);
        m.Entity<Feedback>().ToTable("feedback");
        m.Entity<SupportTicket>().ToTable("support_tickets");

        // الحالات تُخزَّن نصوصًا مقروءة (waiting, no_show...) مثل نسخة Python
        m.Entity<Ticket>().Property(x => x.Status).HasConversion(EnumConv<TicketStatus>()).HasMaxLength(20);
        m.Entity<User>().Property(x => x.Role).HasConversion(EnumConv<Role>()).HasMaxLength(20);
        m.Entity<Staff>().Property(x => x.Role).HasConversion(EnumConv<Role>()).HasMaxLength(20);
        m.Entity<ServiceRequest>().Property(x => x.Status).HasConversion(EnumConv<RequestStatus>()).HasMaxLength(20);
        m.Entity<Document>().Property(x => x.Status).HasConversion(EnumConv<DocStatus>()).HasMaxLength(20);

        var (c1, k1) = Json<List<string>>();
        m.Entity<Department>().Property(x => x.Directions).HasConversion(c1, k1);
        m.Entity<Rating>().Property(x => x.Topics).HasConversion(c1, k1);
        m.Entity<Feedback>().Property(x => x.Topics).HasConversion(c1, k1);
        var (c2, k2) = Json<List<Condition>>();
        m.Entity<Service>().Property(x => x.Conditions).HasConversion(c2, k2);
        var (c3, k3) = Json<Dictionary<string, bool>>();
        m.Entity<User>().Property(x => x.Prefs).HasConversion(c3, k3);
        var (c4, k4) = Json<Dictionary<string, string>>();
        m.Entity<ServiceRequest>().Property(x => x.Fields).HasConversion(c4, k4);

        // أسماء الأعمدة snake_case مثل نسخة Python (full_name, nid_hash ...)
        foreach (var e in m.Model.GetEntityTypes())
            foreach (var p in e.GetProperties())
                p.SetColumnName(Snake(p.Name));
    }
}
