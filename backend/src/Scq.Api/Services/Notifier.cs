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
    public readonly List<(PushSubscription sub, string title, string body)> Pushes = new();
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
        if (!string.IsNullOrEmpty(o.VapidPrivateKey) && user.Pref("push"))
            foreach (var s in db.PushSubscriptions.Where(x => x.UserId == user.Id).ToList())
                outbox.Pushes.Add((s, title, body));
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

/// <summary>يبعت إشعار الموبايل (Web Push). الاشتراك اللي انتهى (404/410) بيتمسح.</summary>
public class PushSender(IOptions<ScqOptions> opt, IServiceScopeFactory scopes, ILogger<PushSender> log)
{
    readonly ScqOptions o = opt.Value;
    readonly WebPush.WebPushClient client = new();
    public virtual async Task Send(PushSubscription s, string title, string body)
    {
        if (string.IsNullOrEmpty(o.VapidPrivateKey) || string.IsNullOrEmpty(o.VapidPublicKey)) return;
        try
        {
            var payload = System.Text.Json.JsonSerializer.Serialize(new { title, body, url = "/student/home" });
            await client.SendNotificationAsync(new WebPush.PushSubscription(s.Endpoint, s.P256dh, s.Auth), payload,
                new WebPush.VapidDetails(o.VapidSubject, o.VapidPublicKey, o.VapidPrivateKey));
        }
        catch (WebPush.WebPushException e) when (e.StatusCode is HttpStatusCode.Gone or HttpStatusCode.NotFound)
        {
            using var scope = scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.PushSubscriptions.RemoveRange(db.PushSubscriptions.Where(x => x.Endpoint == s.Endpoint));
            await db.SaveChangesAsync();
        }
        catch (Exception e) { log.LogError(e, "push failed"); }   // الإشعار لا يوقف النظام
    }
}

/// <summary>يرسل محتوى الـ Outbox بعد الـ commit (في الخلفية حتى لا يتأخر الرد).</summary>
public class Dispatcher(Outbox outbox, Realtime rt, Mailer mailer, PushSender push)
{
    public void Flush()
    {
        var ws = outbox.Ws.ToList(); var mails = outbox.Emails.ToList(); var pushes = outbox.Pushes.ToList();
        outbox.Ws.Clear(); outbox.Emails.Clear(); outbox.Pushes.Clear();
        _ = Task.Run(async () =>
        {
            foreach (var (room, p) in ws) await rt.Broadcast(room, p);
            foreach (var (to, s, b) in mails) await mailer.Send(to, s, b);
            foreach (var (sub, t, b) in pushes) await push.Send(sub, t, b);
        });
    }
}
