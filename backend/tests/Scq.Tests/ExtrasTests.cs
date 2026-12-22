using Scq.Api.Data;

namespace Scq.Tests;

/// <summary>شهادة إتمام الخدمة بـ QR + صفحة التحقق + رفع المستندات من الموبايل.</summary>
public class ExtrasTests
{
    [Fact]
    public async Task Certificate_only_when_ready_and_verifiable()
    {
        using var e = new Env();
        var st = e.St("101");
        var rid = (await e.Post("/requests", new { service_id = e.S1 }, st)).I("id");
        Assert.Equal(409, (await e.Get($"/requests/{rid}/certificate.pdf", st)).Status);
        e.Db(db => { db.ServiceRequests.Find(rid)!.Status = RequestStatus.Ready; db.SaveChanges(); });
        var pdf = await e.Get($"/requests/{rid}/certificate.pdf", st);
        Assert.Equal(200, pdf.Status);
        Assert.Equal("%PDF", System.Text.Encoding.ASCII.GetString(pdf.Bytes, 0, 4));
        Assert.Equal(404, (await e.Get($"/requests/{rid}/certificate.pdf", e.St("102"))).Status);   // طالب تاني

        var sig = e.Scoped(sp => ((Scq.Api.Security.SecurityService)sp.GetService(typeof(Scq.Api.Security.SecurityService))!).Sign($"cert:{rid}"));
        var ok = await e.Get($"/verify/{rid}-{sig}");
        Assert.True(ok["valid"].GetValue<bool>());
        Assert.False((await e.Get($"/verify/{rid}-AAAAAAAAAAAAAAAAAAAAAA"))["valid"].GetValue<bool>());   // توقيع مزوّر
        Assert.False((await e.Get($"/verify/{rid + 1}-{sig}"))["valid"].GetValue<bool>());
    }

    [Fact]
    public async Task Mobile_relay_upload()
    {
        using var e = new Env();
        var st = e.St("101");
        var token = (await e.Post("/relay", new { targets = new[] { new { key = "national-id-0", label = "البطاقة - الوجه الأمامي" } } }, st)).S("token");
        Assert.False((await e.Get($"/relay/{token}"))["targets"][0]!["done"]!.GetValue<bool>());
        var up = await e.Upload($"/relay/{token}/files", Png.Make(), "id.png", null, new() { ["key"] = "national-id-0" });
        Assert.Equal(201, up.Status);
        Assert.Equal(415, (await e.Upload($"/relay/{token}/files", "hello"u8.ToArray(), "x.txt", null, new() { ["key"] = "k" })).Status);
        Assert.True((await e.Get($"/relay/{token}"))["targets"][0]!["done"]!.GetValue<bool>());
        Assert.Equal(200, (await e.Get($"/relay/{token}/qr.png", st)).Status);
        var list = await e.Get($"/relay/{token}/files", st);
        Assert.Single(list.Arr);
        Assert.Equal("national-id-0", list.Arr[0]!["key"]!.GetValue<string>());
        var file = await e.Get($"/relay/{token}/files/{up.S("id")}", st);
        Assert.Equal(200, file.Status);
        Assert.Equal(403, (await e.Get($"/relay/{token}/files", e.St("102"))).Status);           // مش صاحب الرابط
        Assert.Equal(404, (await e.Upload($"/relay/{token}x/files", Png.Make(), "a.png", null, new() { ["key"] = "k" })).Status);
    }
}
