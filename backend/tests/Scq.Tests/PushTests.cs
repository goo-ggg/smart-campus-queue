using Microsoft.Extensions.DependencyInjection;
using Scq.Api.Data;
using Scq.Api.Services;

namespace Scq.Tests;

/// <summary>إشعارات الموبايل (Web Push): المفتاح، الاشتراك، والإرسال مع كل إشعار.</summary>
public class PushTests
{
    static readonly object Sub = new { endpoint = "https://push.example.com/abc", keys = new { p256dh = "BKey", auth = "AuthKey" } };

    [Fact]
    public async Task Disabled_without_keys()
    {
        using var e = new Env();
        var k = await e.Get("/push/key");
        Assert.False(k["enabled"].GetValue<bool>());
        Assert.Equal(401, (await e.Post("/push/subscribe", Sub)).Status);
    }

    [Fact]
    public async Task Subscribe_then_notification_is_pushed()
    {
        var keys = WebPush.VapidHelper.GenerateVapidKeys();
        using var e = new Env(o => { o.VapidPublicKey = keys.PublicKey; o.VapidPrivateKey = keys.PrivateKey; });
        Assert.True((await e.Get("/push/key"))["enabled"].GetValue<bool>());
        var tok = e.St("101");
        Assert.Equal(204, (await e.Post("/push/subscribe", Sub, tok)).Status);
        Assert.Equal(204, (await e.Post("/push/subscribe", Sub, tok)).Status);   // نفس الجهاز مرتين = اشتراك واحد
        Assert.Equal(1, e.Db(db => db.PushSubscriptions.Count()));

        var uid = e.UserId(student: "101");
        e.Scoped(sp =>
        {
            var db = sp.GetRequiredService<AppDbContext>();
            sp.GetRequiredService<Notifier>().Notify(db.Users.Find(uid), "دورك قرّب", "فاضل 3 قدامك", "near");
            db.SaveChanges(); sp.GetRequiredService<Dispatcher>().Flush();
            return 0;
        });
        for (var i = 0; i < 50 && e.Push.Sent.Count == 0; i++) await Task.Delay(50);
        Assert.Contains(e.Push.Sent, x => x.title == "دورك قرّب");

        Assert.Equal(204, (await e.Post("/push/unsubscribe", new { endpoint = "https://push.example.com/abc" }, tok)).Status);
        Assert.Equal(0, e.Db(db => db.PushSubscriptions.Count()));
    }
}
