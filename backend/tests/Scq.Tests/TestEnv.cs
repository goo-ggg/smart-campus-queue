using System.IO.Compression;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Scq.Api;
using Scq.Api.Data;
using Scq.Api.Security;
using Scq.Api.Services;

[assembly: CollectionBehavior(DisableTestParallelization = true)]   // كل بيئة لها قاعدة بيانات، لكن الإعدادات عبر متغيرات البيئة

namespace Scq.Tests;

/// <summary>رد HTTP مبسّط: الحالة + JSON + البايتات.</summary>
public record Res(int Status, JsonNode? Json, byte[] Bytes)
{
    public JsonNode this[string k] => Json![k]!;
    public string S(string k) => Json![k]!.GetValue<string>();
    public int I(string k) => Json![k]!.GetValue<int>();
    public JsonArray Arr => Json!.AsArray();
}

/// <summary>خدمة الذكاء الاصطناعي «متوقفة»: كل النداءات ترجع null فنختبر أن الباك يكمل شغله بدونها.</summary>
public class AiDown : IAiClient
{
    public Task<double?> PredictWait(int s, double a, int ah, int oc, DateTime w) => Task.FromResult<double?>(null);
    public Task<JsonNode?> TrainWait(IEnumerable<object> rows) => Task.FromResult<JsonNode?>(null);
    public Task<JsonNode?> Forecast(object body) => Task.FromResult<JsonNode?>(null);
    public Task<JsonNode?> Assistant(object body) => Task.FromResult<JsonNode?>(null);
    public Task<JsonNode?> Sentiment(string text, int? stars) => Task.FromResult<JsonNode?>(null);
    public Task<JsonObject?> AnalyzeDocument(byte[] d, string ct, string? rd, double? fee, bool n, bool o) => Task.FromResult<JsonObject?>(null);
}

/// <summary>بريد وهمي يحفظ الرسائل بدل إرسالها.</summary>
public class FakeMailer(IOptions<ScqOptions> o, ILogger<Mailer> l) : Mailer(o, l)
{
    public readonly List<(string to, string subject, string body)> Sent = new();
    public override Task Send(string to, string subject, string body) { lock (Sent) Sent.Add((to, subject, body)); return Task.CompletedTask; }
}

/// <summary>إشعارات موبايل وهمية تحفظ اللي اتبعت بدل ما تكلم المتصفح.</summary>
public class FakePushSender(IOptions<ScqOptions> o, IServiceScopeFactory sc, ILogger<PushSender> l) : PushSender(o, sc, l)
{
    public readonly List<(string endpoint, string title)> Sent = new();
    public override Task Send(PushSubscription s, string title, string body) { lock (Sent) Sent.Add((s.Endpoint, title)); return Task.CompletedTask; }
}

/// <summary>بيئة اختبار (نفس conftest.py): قسمان + 3 خدمات + 3 شبابيك + 6 طلاب + 5 موظفين.
/// AI: لو SCQ_TEST_AI_URL موجود نستخدم خدمة Python الحقيقية، وإلا AiDown.</summary>
public sealed class Env : IDisposable
{
    public const string PW = "Passw0rd1";
    public static readonly string? AiUrl = Environment.GetEnvironmentVariable("SCQ_TEST_AI_URL");
    public bool RealAi { get; }
    readonly string dir = Path.Combine(Path.GetTempPath(), "scq-test-" + Guid.NewGuid().ToString("N"));
    readonly WebApplicationFactory<Program> app;
    public readonly HttpClient C;
    public FakePushSender Push => (FakePushSender)app.Services.GetRequiredService<PushSender>();
    public FakeMailer Mail => (FakeMailer)app.Services.GetRequiredService<Mailer>();
    public int Dept, Dept2, S1, S2, S3;

    public Env(Action<ScqOptions>? tweak = null, bool realAi = false)
    {
        RealAi = realAi && AiUrl != null;
        Directory.CreateDirectory(dir);
        var vars = new Dictionary<string, string?>
        {
            ["ConnectionStrings__Default"] = $"Data Source={dir}/scq.db", ["Scq__AutoMigrate"] = "true", ["Scq__EnableSweeper"] = "false",
            ["Scq__UploadDir"] = $"{dir}/uploads", ["Scq__KioskKey"] = "kiosk-test", ["Scq__RateLimitPerMinute"] = "10000",
            ["Scq__SmtpHost"] = "", ["Logging__LogLevel__Default"] = "Warning", ["Scq__AiUrl"] = AiUrl ?? "http://127.0.0.1:9",
        };
        foreach (var (k, v) in vars) Environment.SetEnvironmentVariable(k, v);
        app = new WebApplicationFactory<Program>().WithWebHostBuilder(b => b.ConfigureTestServices(s =>
        {
            s.AddSingleton<Mailer, FakeMailer>();
            s.AddSingleton<PushSender, FakePushSender>();
            if (!RealAi) s.AddSingleton<IAiClient, AiDown>();
            if (tweak != null) s.PostConfigure(tweak);
        }));
        C = app.CreateClient();
        Seed();
    }

    public HttpClient Raw => C;
    public Microsoft.AspNetCore.TestHost.TestServer Server => app.Server;

    void Seed() => Db(db =>
    {
        var sec = Sec;
        var d = new Department { Name = "شؤون الطلاب" };
        var d2 = new Department { Name = "الخزينة" };
        db.Departments.AddRange(d, d2);
        db.SaveChanges();
        var s1 = new Service { DepartmentId = d.Id, Name = "إثبات قيد", Prefix = "A", AvgMinutes = 5,
            RequiredDocuments = { new RequiredDocument { Name = "صورة البطاقة" }, new RequiredDocument { Name = "صورة شخصية", IsMandatory = false } } };
        var s2 = new Service { DepartmentId = d.Id, Name = "بيان درجات", Prefix = "B", AvgMinutes = 8 };
        var s3 = new Service { DepartmentId = d2.Id, Name = "سداد المصروفات", Prefix = "F", AvgMinutes = 4 };
        db.Services.AddRange(s1, s2, s3);
        db.SaveChanges();
        db.Counters.AddRange(new Counter { DepartmentId = d.Id, Name = "شباك 1", Services = { s1, s2 } },
            new Counter { DepartmentId = d.Id, Name = "شباك 2", Services = { s2 } },
            new Counter { DepartmentId = d2.Id, Name = "شباك الخزينة", Services = { s3 } });
        for (var i = 1; i <= 6; i++)
        {
            var nid = $"3060424160{i:D4}";
            db.Students.Add(new Student { Code = $"10{i}", FullName = $"طالب {i}", AcademicYear = 1, NidHash = sec.HashNid(nid), NidLast4 = nid[^4..] });
        }
        foreach (var (role, name, dept) in new[] { (Role.Staff, "موظف أ", d), (Role.Staff, "موظف ب", d), (Role.Staff, "موظف خزينة", d2),
                     (Role.Supervisor, "مشرف", d), (Role.Admin, "أدمن", d) })
        {
            var sf = new Staff { FullName = name, NidHash = sec.HashNid(name), NidLast4 = "0000", DepartmentId = dept.Id, Role = role, IsActivated = true };
            db.Staff.Add(sf);
            db.SaveChanges();
            db.Users.Add(new User { NidHash = sf.NidHash, PasswordHash = SecurityService.HashPassword(PW), Role = role, StaffId = sf.Id });
        }
        db.SaveChanges();
        (Dept, Dept2, S1, S2, S3) = (d.Id, d2.Id, s1.Id, s2.Id, s3.Id);
    });

    public SecurityService Sec => app.Services.GetRequiredService<SecurityService>();

    public void Db(Action<AppDbContext> f)
    {
        using var scope = app.Services.CreateScope();
        f(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    public T Db<T>(Func<AppDbContext, T> f)
    {
        using var scope = app.Services.CreateScope();
        return f(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    public T Scoped<T>(Func<IServiceProvider, T> f)
    {
        using var scope = app.Services.CreateScope();
        return f(scope.ServiceProvider);
    }

    /// <summary>مستخدم الطالب (يُنشأ حسابه عند أول طلب) أو الموظف بالاسم.</summary>
    public int UserId(string? student = null, string? staff = null) => Db(db =>
    {
        if (student != null)
        {
            var st = db.Students.Single(x => x.Code == student);
            var u = db.Users.FirstOrDefault(x => x.StudentId == st.Id);
            if (u == null)
            {
                u = new User { NidHash = st.NidHash, PasswordHash = SecurityService.HashPassword(PW), Role = Role.Student, StudentId = st.Id, Email = $"s{student}@test.eg" };
                db.Users.Add(u);
                db.SaveChanges();
            }
            return u.Id;
        }
        var sf = db.Staff.Single(x => x.FullName == staff);
        return db.Users.Single(x => x.StaffId == sf.Id).Id;
    });

    string TokenFor(int uid) => Db(db => Sec.MakeToken(db.Users.Find(uid)!, "access"));
    /// <summary>رمز دخول لطالب بالكود.</summary>
    public string St(string code) => TokenFor(UserId(student: code));
    /// <summary>رمز دخول لموظف بالاسم.</summary>
    public string Sf(string name) => TokenFor(UserId(staff: name));

    public int Counter(string name) => Db(db => db.Counters.Single(c => c.Name == name).Id);
    public List<string> Kinds(string? student = null, string? staff = null)
    {
        var uid = UserId(student, staff);
        return Db(db => db.Notifications.Where(n => n.UserId == uid).OrderBy(n => n.Id).Select(n => n.Kind).ToList());
    }

    // ------------------------------------------------------------ HTTP
    static readonly JsonSerializerOptions JsonOpt = new() { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    public async Task<Res> Send(HttpMethod m, string url, object? body = null, string? token = null, HttpContent? content = null,
        Dictionary<string, string>? headers = null)
    {
        var req = new HttpRequestMessage(m, url);
        if (token != null) req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        foreach (var (k, v) in headers ?? new()) req.Headers.Add(k, v);
        req.Content = content ?? (body == null ? null : new StringContent(JsonSerializer.Serialize(body, JsonOpt), Encoding.UTF8, "application/json"));
        var r = await C.SendAsync(req);
        var bytes = await r.Content.ReadAsByteArrayAsync();
        JsonNode? j = null;
        if (r.Content.Headers.ContentType?.MediaType?.Contains("json") == true && bytes.Length > 0) j = JsonNode.Parse(bytes);
        return new Res((int)r.StatusCode, j, bytes);
    }

    public Task<Res> Get(string url, string? token = null) => Send(HttpMethod.Get, url, token: token);
    public Task<Res> Post(string url, object? body = null, string? token = null, Dictionary<string, string>? headers = null) =>
        Send(HttpMethod.Post, url, body, token, headers: headers);
    public Task<Res> Patch(string url, object? body = null, string? token = null) => Send(HttpMethod.Patch, url, body ?? new { }, token);
    public Task<Res> Put(string url, object? body = null, string? token = null) => Send(HttpMethod.Put, url, body, token);

    public Task<Res> Upload(string url, byte[] file, string name, string? token, Dictionary<string, string>? form = null)
    {
        var mp = new MultipartFormDataContent();
        mp.Add(new ByteArrayContent(file), "file", name);
        foreach (var (k, v) in form ?? new()) mp.Add(new StringContent(v), k);
        return Send(HttpMethod.Post, url, token: token, content: mp);
    }

    // ------------------------------------------------------------ اختصارات شائعة
    public Task<Res> Book(string code, int service, object? extra = null)
    {
        var body = new Dictionary<string, object?> { ["service_id"] = service };
        if (extra != null) foreach (var p in extra.GetType().GetProperties()) body[p.Name] = p.GetValue(extra);
        return Post("/tickets", body, St(code));
    }

    public async Task<int> Open(string counter, string staff)
    {
        var cid = Counter(counter);
        var r = await Post($"/counters/{cid}/open", null, Sf(staff));
        Assert.Equal(200, r.Status);
        return cid;
    }

    public void Dispose()
    {
        C.Dispose();
        app.Dispose();
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        try { Directory.Delete(dir, true); } catch { }
    }
}

/// <summary>صور PNG للاختبار بدون مكتبات: ضوضاء حادة (واضحة) أو لون رمادي ثابت (مهزوزة).</summary>
public static class Png
{
    public static byte[] Make(bool sharp = true, int w = 900, int h = 700)
    {
        var rng = new Random(0);
        var raw = new byte[(w + 1) * h];
        for (var y = 0; y < h; y++)
        {
            raw[y * (w + 1)] = 0;
            for (var x = 0; x < w; x++) raw[y * (w + 1) + 1 + x] = sharp ? (byte)rng.Next(256) : (byte)128;
        }
        using var z = new MemoryStream();
        using (var zs = new ZLibStream(z, CompressionLevel.Fastest, true)) zs.Write(raw);
        using var o = new MemoryStream();
        o.Write(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A });
        var ihdr = new byte[13];
        BE(ihdr, 0, w); BE(ihdr, 4, h); ihdr[8] = 8; ihdr[9] = 0;   // 8-bit grayscale
        Chunk(o, "IHDR", ihdr); Chunk(o, "IDAT", z.ToArray()); Chunk(o, "IEND", Array.Empty<byte>());
        return o.ToArray();
    }

    static void BE(byte[] b, int i, int v) { b[i] = (byte)(v >> 24); b[i + 1] = (byte)(v >> 16); b[i + 2] = (byte)(v >> 8); b[i + 3] = (byte)v; }

    static void Chunk(Stream o, string type, byte[] data)
    {
        var len = new byte[4]; BE(len, 0, data.Length); o.Write(len);
        var td = Encoding.ASCII.GetBytes(type).Concat(data).ToArray();
        o.Write(td);
        var crc = new byte[4]; BE(crc, 0, (int)Crc(td)); o.Write(crc);
    }

    static uint Crc(byte[] d)
    {
        var c = 0xFFFFFFFFu;
        foreach (var b in d)
        {
            c ^= b;
            for (var k = 0; k < 8; k++) c = (c & 1) != 0 ? 0xEDB88320u ^ (c >> 1) : c >> 1;
        }
        return c ^ 0xFFFFFFFFu;
    }
}
