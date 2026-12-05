using System.Net;
using System.Net.Mail;
using Microsoft.Extensions.Options;
using Scq.Api.Data;

namespace Scq.Api.Services;

/// <summary>الإشعارات: سجل داخل التطبيق + WebSocket + بريد (اختياري ومجاني).
/// المنطق يضيف للـ Outbox، والمسار يرسلها بعد حفظ قاعدة البيانات.</summary>
public class Outbox
{
    public readonly List<(string room, object payload)> Ws = new();
    public readonly List<(string to, string subject, string body)> Emails = new();
}

public class Notifier(AppDbContext db, Outbox outbox, IOptions<ScqOptions> opt)
{
    readonly ScqOptions o = opt.Value;

    public void Notify(User? user, string title, string body, string kind = "info")
    {
        if (user == null) return;                                   // طالب حجز من الكشك بلا حساب
        if (kind == "near" && !user.Pref("near_turn")) return;       // أوقف «دورك قرّب»
        db.Notifications.Add(new Notification { UserId = user.Id, Title = title, Body = body, Kind = kind });
        outbox.Ws.Add(($"user:{user.Id}", new { type = "notification", kind, title, body }));
        if (!string.IsNullOrEmpty(user.Email) && !string.IsNullOrEmpty(o.SmtpHost) && user.Pref("email"))
            outbox.Emails.Add((user.Email!, title, body));
    }

    public void NotifyStudent(Student? s, string title, string body, string kind = "info") => Notify(s?.User, title, body, kind);
    public void PushDept(int deptId) => outbox.Ws.Add(($"dept:{deptId}", new { type = "queue_update" }));
    public void Announce(int deptId, string number, string counter) =>
        outbox.Ws.Add(($"dept:{deptId}", new { type = "called", number, counter }));
}

public class Mailer(IOptions<ScqOptions> opt, ILogger<Mailer> log)
{
    readonly ScqOptions o = opt.Value;
    public virtual async Task Send(string to, string subject, string body)
    {
        if (string.IsNullOrEmpty(o.SmtpHost)) return;
        try
        {
            using var c = new SmtpClient(o.SmtpHost, o.SmtpPort) { EnableSsl = true };
            if (!string.IsNullOrEmpty(o.SmtpUser)) c.Credentials = new NetworkCredential(o.SmtpUser, o.SmtpPassword);
            using var m = new MailMessage(o.SmtpFrom ?? o.SmtpUser!, to, subject, body)
            { BodyEncoding = System.Text.Encoding.UTF8, SubjectEncoding = System.Text.Encoding.UTF8, HeadersEncoding = System.Text.Encoding.UTF8 };   // العربي يوصل سليم
            await c.SendMailAsync(m);
        }
        catch (Exception e) { log.LogError(e, "email failed"); }   // البريد لا يوقف النظام
    }
}

/// <summary>يرسل محتوى الـ Outbox بعد الـ commit (في الخلفية حتى لا يتأخر الرد).</summary>
public class Dispatcher(Outbox outbox, Realtime rt, Mailer mailer)
{
    public void Flush()
    {
        var ws = outbox.Ws.ToList(); var mails = outbox.Emails.ToList();
        outbox.Ws.Clear(); outbox.Emails.Clear();
        _ = Task.Run(async () =>
        {
            foreach (var (room, p) in ws) await rt.Broadcast(room, p);
            foreach (var (to, s, b) in mails) await mailer.Send(to, s, b);
        });
    }
}
