using Scq.Api.Data;

namespace Scq.Tests;

/// <summary>المرحلة 2: التسجيل والدخول والجلسات.</summary>
public class AuthTests
{
    const string NID1 = "30604241600001";   // الطالب 101

    static Task<Res> Reg(Env e, object? extra = null)
    {
        var b = new Dictionary<string, object?> { ["code"] = "101", ["national_id"] = NID1, ["password"] = Env.PW, ["accept_terms"] = true, ["email"] = "s101@test.eg" };
        if (extra != null) foreach (var p in extra.GetType().GetProperties()) b[p.Name] = p.GetValue(extra);
        return e.Post("/auth/student/register", b);
    }

    static Task<Res> Login(Env e, string nid = NID1, string pw = Env.PW) => e.Post("/auth/login", new { national_id = nid, password = pw });

    [Fact]
    public async Task Register_login_me()
    {
        using var e = new Env();
        Assert.Equal(201, (await Reg(e, new { email = "a@test.eg" })).Status);
        var tok = (await Login(e)).S("access_token");
        var me = await e.Get("/auth/me", tok);
        Assert.Equal("student", me.S("role"));
        Assert.Equal("101", me.S("code"));
        Assert.Equal("a@test.eg", me.S("email"));
    }

    [Fact]
    public async Task Register_rejections()
    {
        using var e = new Env();
        Assert.Equal(400, (await Reg(e, new { national_id = "30604241699999" })).Status);
        Assert.Equal(400, (await e.Post("/auth/student/register", new { code = "999", national_id = NID1, password = Env.PW, accept_terms = true, email = "x@test.eg" })).Status);
        Assert.Equal(422, (await Reg(e, new { password = "123" })).Status);
        Assert.Equal(422, (await Reg(e, new { email = "bad" })).Status);
        Assert.Equal(422, (await Reg(e, new { email = (string?)null })).Status);   // الإيميل إجباري
        Assert.Equal(201, (await Reg(e)).Status);
        Assert.Equal(409, (await Reg(e)).Status);
    }

    [Fact]
    public async Task Staff_activate()
    {
        using var e = new Env();
        e.Db(db => { db.Staff.Add(new Staff { FullName = "جديد", NidHash = e.Sec.HashNid("28004089966237"), NidLast4 = "6237", DepartmentId = e.Dept }); db.SaveChanges(); });
        Assert.Equal(400, (await e.Post("/auth/staff/activate", new { national_id = "29999999999999", password = Env.PW, email = "st1@test.eg" })).Status);
        Assert.Equal(201, (await e.Post("/auth/staff/activate", new { national_id = "28004089966237", password = Env.PW, email = "st2@test.eg" })).Status);
        Assert.Equal(409, (await e.Post("/auth/staff/activate", new { national_id = "28004089966237", password = Env.PW, email = "st2@test.eg" })).Status);
        var me = await e.Get("/auth/me", (await Login(e, "28004089966237")).S("access_token"));
        Assert.Equal("staff", me.S("role"));
        Assert.Equal("شؤون الطلاب", me.S("department"));
    }

    [Fact]
    public async Task Lockout_after_5_wrong_passwords()
    {
        using var e = new Env();
        await Reg(e);
        for (var i = 0; i < 5; i++) Assert.Equal(401, (await Login(e, pw: "wrong1234")).Status);
        Assert.Equal(429, (await Login(e)).Status);
    }

    [Fact]
    public async Task Refresh_and_logout_invalidates_everything()
    {
        using var e = new Env();
        var tok = await Reg(e);
        Assert.Equal(401, (await e.Post("/auth/refresh", new { refresh_token = tok.S("access_token") })).Status);   // access لا يصلح للتجديد
        Assert.Equal(200, (await e.Post("/auth/refresh", new { refresh_token = tok.S("refresh_token") })).Status);
        Assert.Equal(204, (await e.Post("/auth/logout", null, tok.S("access_token"))).Status);
        Assert.Equal(401, (await e.Get("/auth/me", tok.S("access_token"))).Status);
        Assert.Equal(401, (await e.Post("/auth/refresh", new { refresh_token = tok.S("refresh_token") })).Status);
    }

    [Fact]
    public async Task Password_reset_flow()
    {
        using var e = new Env();
        await Reg(e, new { email = "r@test.eg" });
        Assert.Equal(202, (await e.Post("/auth/password/forgot", new { national_id = NID1 })).Status);
        Assert.Equal(202, (await e.Post("/auth/password/forgot", new { national_id = "30604241699999" })).Status);   // نفس الرد
        var mail = Assert.Single(e.Mail.Sent, m => m.subject == "استعادة كلمة المرور");
        Assert.Equal("r@test.eg", mail.to);
        var token = mail.body.Split("token=")[1].Trim();
        Assert.Equal(204, (await e.Post("/auth/password/reset", new { token, new_password = "NewPass123" })).Status);
        Assert.Equal(400, (await e.Post("/auth/password/reset", new { token, new_password = "NewPass123" })).Status);
        Assert.Equal(200, (await Login(e, pw: "NewPass123")).Status);
    }

    [Fact]
    public async Task Change_password_and_role_guard()
    {
        using var e = new Env();
        var h = e.St("101");
        Assert.Equal(400, (await e.Post("/auth/password/change", new { old_password = "x", new_password = "NewPass123" }, h)).Status);
        Assert.Equal(204, (await e.Post("/auth/password/change", new { old_password = Env.PW, new_password = "NewPass123" }, h)).Status);
        Assert.Equal(403, (await e.Get("/admin/services", e.St("102"))).Status);   // الطالب لا يدخل لوحة الإدارة
        Assert.Equal(401, (await e.Get("/admin/services")).Status);
    }
}
