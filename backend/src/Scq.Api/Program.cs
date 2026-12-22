using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuestPDF.Infrastructure;
using Scq.Api;
using Scq.Api.Cli;
using Scq.Api.Data;
using Scq.Api.Security;
using Scq.Api.Services;

QuestPDF.Settings.License = LicenseType.Community;   // مجاني للمشاريع التعليمية والصغيرة
var builder = WebApplication.CreateBuilder(args.Where(a => !a.StartsWith("cmd:")).ToArray());
var cfg = builder.Configuration;
builder.Services.Configure<ScqOptions>(cfg.GetSection("Scq"));
var opt = cfg.GetSection("Scq").Get<ScqOptions>() ?? new ScqOptions();
if (builder.Environment.IsProduction() && (opt.NidPepper.StartsWith("change-me") || opt.JwtSecret.StartsWith("change-me") || opt.JwtSecret.Length < 32))
    throw new InvalidOperationException("اضبط Scq__NidPepper و Scq__JwtSecret (32 حرفًا على الأقل) قبل التشغيل في الإنتاج");

// ---------------- قاعدة البيانات: PostgreSQL في التشغيل، SQLite للتطوير والاختبارات
var conn = cfg.GetConnectionString("Default") ?? "Data Source=scq.db";
builder.Services.AddDbContext<AppDbContext>(o =>
{
    o.UseLazyLoadingProxies();
    if (conn.StartsWith("Data Source", StringComparison.OrdinalIgnoreCase)) o.UseSqlite(conn);
    else o.UseNpgsql(conn);
});

// ---------------- الخدمات
builder.Services.AddHttpContextAccessor();
builder.Services.AddSingleton<SecurityService>();
builder.Services.AddSingleton<Realtime>();
builder.Services.AddSingleton<Mailer>();
builder.Services.AddSingleton<PushSender>();
builder.Services.AddScoped<Outbox>();
builder.Services.AddScoped<Notifier>();
builder.Services.AddScoped<Dispatcher>();
builder.Services.AddScoped<Audit>();
builder.Services.AddScoped<QueueService>();
builder.Services.AddScoped<StatsService>();
builder.Services.AddScoped<Importer>();
builder.Services.AddScoped<DocumentInspector>();
builder.Services.AddScoped<Scq.Api.Controllers.Views>();
builder.Services.AddHttpClient<IAiClient, HttpAiClient>(c => c.BaseAddress = new Uri(opt.AiUrl));
if (opt.EnableSweeper) builder.Services.AddHostedService<Sweeper>();

// ---------------- JSON + أخطاء التحقق بنفس شكل نسخة Python ({"detail": "..."} و 422)
builder.Services.AddControllers().AddJsonOptions(o => Json.Configure(o.JsonSerializerOptions))
    .ConfigureApiBehaviorOptions(o => o.InvalidModelStateResponseFactory = ctx =>
    {
        var msg = ctx.ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).FirstOrDefault(m => m != "")
                  ?? "بيانات غير صالحة";
        return new ObjectResult(new { detail = msg }) { StatusCode = 422 };
    });

// ---------------- الدخول: JWT + التحقق من token_version (الخروج يبطل كل الجلسات)
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
{
    var sec = new SecurityService(Microsoft.Extensions.Options.Options.Create(opt));
    o.MapInboundClaims = false;
    o.TokenValidationParameters = sec.Params();
    o.Events = new JwtBearerEvents
    {
        OnTokenValidated = async ctx =>
        {
            var p = ctx.Principal!;
            var db = ctx.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
            var id = int.Parse(p.FindFirst("sub")!.Value);
            var u = await db.Users.Include(x => x.Student).Include(x => x.StaffProfile).ThenInclude(s => s!.Department)
                .FirstOrDefaultAsync(x => x.Id == id);
            if (p.FindFirst("type")?.Value != "access" || u == null || !u.IsActive || p.FindFirst("ver")?.Value != u.TokenVersion.ToString())
            { ctx.Fail("الجلسة غير صالحة أو منتهية"); return; }
            ctx.HttpContext.Items["user"] = u;
            // الدور من قاعدة البيانات (لو اتغير بعد إصدار الرمز)
            var ident = new System.Security.Claims.ClaimsIdentity(p.Claims.Where(c => c.Type != "role"), "jwt", "sub", "role");
            ident.AddClaim(new System.Security.Claims.Claim("role", u.Role.ToString().ToLowerInvariant()));
            ctx.Principal = new System.Security.Claims.ClaimsPrincipal(ident);
        },
        OnChallenge = async ctx =>
        {
            ctx.HandleResponse();
            ctx.Response.StatusCode = 401;
            var msg = ctx.Request.Headers.Authorization.Count == 0 ? "غير مسجّل الدخول" : "الجلسة غير صالحة أو منتهية";
            await ctx.Response.WriteAsJsonAsync(new { detail = msg });
        },
        OnForbidden = async ctx =>
        {
            ctx.Response.StatusCode = 403;
            await ctx.Response.WriteAsJsonAsync(new { detail = "لا تملك صلاحية" });
        },
    };
});
builder.Services.AddAuthorization();

// ---------------- تحديد معدل الطلبات للمسارات الحساسة (مجاني ومدمج في ASP.NET Core)
string[] limited = { "/auth/", "/kiosk/", "/ai/assistant" };
builder.Services.AddRateLimiter(o =>
{
    o.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(ctx =>
    {
        var path = ctx.Request.Path.Value ?? "";
        if (ctx.Request.Method == "GET" || !limited.Any(path.StartsWith)) return RateLimitPartition.GetNoLimiter("none");
        return RateLimitPartition.GetFixedWindowLimiter($"{ctx.Connection.RemoteIpAddress}|{path}",
            _ => new FixedWindowRateLimiterOptions { PermitLimit = opt.RateLimitPerMinute, Window = TimeSpan.FromMinutes(1) });
    });
    o.OnRejected = async (ctx, _) =>
    {
        ctx.HttpContext.Response.StatusCode = 429;
        await ctx.HttpContext.Response.WriteAsJsonAsync(new { detail = "طلبات كثيرة، انتظر دقيقة" });
    };
});
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.WithOrigins(opt.CorsOrigins.Split(',', StringSplitOptions.TrimEntries))
    .AllowAnyHeader().AllowAnyMethod().AllowCredentials()));
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c => c.SwaggerDoc("v1", new() { Title = "Smart Campus Queue API (C#)", Version = "1.0" }));

var app = builder.Build();

// ---------------- أوامر سطر الأوامر: dotnet Scq.Api.dll cmd:import-students file.xlsx 1
if (args.Any(a => a.StartsWith("cmd:")))
{
    Environment.Exit(await Commands.Run(app.Services, args));
}

if (cfg.GetValue("Scq:AutoMigrate", false))
{
    using var scope = app.Services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    if (db.Database.IsSqlite()) db.Database.EnsureCreated(); else db.Database.Migrate();
}

Bootstrap.Run(app.Services, cfg);

app.Use(async (ctx, next) =>   // أخطاء المنطق → {"detail": "..."} برمزها
{
    try { await next(); }
    catch (AppError e)
    {
        ctx.Response.Clear();
        ctx.Response.StatusCode = e.Status;
        await ctx.Response.WriteAsJsonAsync(new { detail = e.Message }, Json.Options);
    }
});
app.UseSwagger();
app.UseSwaggerUI(c => { c.RoutePrefix = "docs"; c.SwaggerEndpoint("/swagger/v1/swagger.json", "SCQ API"); });
app.UseCors();
app.UseWebSockets();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.MapGet("/health", async (AppDbContext db) =>
{
    await db.Database.ExecuteSqlRawAsync("select 1");
    return Results.Json(new { status = "ok" });
});
app.Run();

public partial class Program;   // للاختبارات (WebApplicationFactory)
