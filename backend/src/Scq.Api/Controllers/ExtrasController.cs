using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using QRCoder;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using Scq.Api.Data;
using Scq.Api.Security;
using R = Scq.Api.Data.RequestStatus;

namespace Scq.Api.Controllers;

/// <summary>شهادة إتمام الخدمة PDF بـ QR للتحقق + رفع المستندات من الموبايل بـ QR.</summary>
public class ExtrasController(AppDbContext db, SecurityService sec, IOptions<ScqOptions> opt) : ApiController
{
    readonly ScqOptions o = opt.Value;

    // ------------------------------------------------------------ الشهادة
    string CertCode(int id) => $"{id}-{sec.Sign($"cert:{id}")}";

    [HttpGet("requests/{id:int}/certificate.pdf"), Authorize(Roles = Roles.Student)]
    public IActionResult Certificate(int id)
    {
        var r = Found(db.ServiceRequests.FirstOrDefault(x => x.Id == id && x.StudentId == Me.StudentId), "الطلب غير موجود");
        if (r.Status is not (R.Ready or R.Delivered)) throw new AppError(409, "الشهادة بتطلع لما الطلب يبقى جاهز");
        if (!System.IO.File.Exists(o.PdfFont)) throw new AppError(503, "خط PDF العربي غير مثبّت على السيرفر");
        QuestPDF.Drawing.FontManager.RegisterFontWithCustomName("ScqArabic", System.IO.File.OpenRead(o.PdfFont));
        var url = $"{o.FrontendUrl.TrimEnd('/')}/verify/{CertCode(r.Id)}";
        using var gen = new QRCodeGenerator();
        var qr = new PngByteQRCode(gen.CreateQrCode(url, QRCodeGenerator.ECCLevel.M)).GetGraphic(8);
        var st = r.Student;
        var rows = new (string k, string v)[]
        {
            ("اسم الطالب", st.FullName), ("الكود الجامعي", st.Code), ("الفرقة", st.AcademicYear.ToString()),
            ("الشعبة", st.Division ?? "—"), ("الخدمة", r.Service.Name), ("رقم الطلب", $"REQ-{r.Id:D5}"),
            ("تاريخ التقديم", r.CreatedAt.ToString("yyyy/MM/dd")), ("تاريخ الإصدار", Clock.Today.ToString("yyyy/MM/dd")),
        };
        var pdf = QuestPDF.Fluent.Document.Create(doc => doc.Page(p =>
        {
            p.Size(PageSizes.A4); p.Margin(40);
            p.DefaultTextStyle(t => t.FontFamily("ScqArabic").FontSize(13));
            p.ContentFromRightToLeft();
            p.Header().Column(c =>
            {
                c.Item().Text(o.CollegeName).FontSize(15).Bold().AlignCenter();
                c.Item().Text("شؤون الطلاب — Smart Campus Queue").FontSize(11).FontColor(Colors.Grey.Darken1).AlignCenter();
                c.Item().PaddingVertical(10).LineHorizontal(1).LineColor(Colors.DeepPurple.Lighten2);
            });
            p.Content().PaddingTop(10).Column(c =>
            {
                c.Item().PaddingBottom(14).Text("شهادة إتمام خدمة").FontSize(22).Bold().FontColor(Colors.DeepPurple.Darken2).AlignCenter();
                c.Item().PaddingBottom(14).Text($"تشهد إدارة شؤون الطلاب بأن الطالب المذكور بياناته أدناه قد أتم خدمة «{r.Service.Name}» إلكترونيًا.").AlignRight();
                c.Item().Table(t =>
                {
                    t.ColumnsDefinition(cd => { cd.RelativeColumn(1); cd.RelativeColumn(2); });
                    foreach (var (k, v) in rows)
                    {
                        t.Cell().Border(0.5f).BorderColor(Colors.Grey.Lighten1).Background(Colors.DeepPurple.Lighten5).Padding(7).Text(k).Bold().AlignRight();
                        t.Cell().Border(0.5f).BorderColor(Colors.Grey.Lighten1).Padding(7).Text(v).AlignRight();
                    }
                });
                c.Item().PaddingTop(24).Row(row =>
                {
                    row.ConstantItem(120).Image(qr);
                    row.RelativeItem().PaddingRight(14).AlignMiddle().Column(x =>
                    {
                        x.Item().Text("للتحقق من صحة الشهادة امسح الرمز أو افتح:").FontSize(11).AlignRight();
                        x.Item().Text(url).FontSize(9).FontColor(Colors.Blue.Darken2).AlignLeft();
                    });
                });
            });
            p.Footer().Text("مستند إلكتروني صادر من النظام ولا يحتاج إلى توقيع.").FontSize(9).FontColor(Colors.Grey.Darken1).AlignCenter();
        })).GeneratePdf();
        return File(pdf, "application/pdf", $"certificate-REQ-{r.Id:D5}.pdf");
    }

    [HttpGet("verify/{code}"), AllowAnonymous]
    public object Verify(string code)
    {
        var parts = code.Split('-', 2);
        if (parts.Length != 2 || !int.TryParse(parts[0], out var id) || !sec.CheckSign($"cert:{id}", parts[1])) return new { valid = false };
        var r = db.ServiceRequests.Find(id);
        if (r == null || r.Status is not (R.Ready or R.Delivered)) return new { valid = false };
        return new { valid = true, student = r.Student.FullName, code = r.Student.Code, service = r.Service.Name,
            request = $"REQ-{r.Id:D5}", status = r.Status == R.Delivered ? "تم الاستلام" : "جاهز للاستلام", updated_at = r.UpdatedAt };
    }

    // ------------------------------------------------------------ رفع من الموبايل
    const int RelayMinutes = 30, RelayMaxFiles = 12;
    string RelayDir(string nonce) => Path.Combine(o.UploadDir, "relay", nonce);

    (string nonce, int uid) ParseRelay(string token)
    {
        var p = token.Split('.');
        if (p.Length != 4 || !long.TryParse(p[1], out var exp) || !int.TryParse(p[2], out var uid)
            || !sec.CheckSign($"relay:{p[0]}.{p[1]}.{p[2]}", p[3]) || p[0].Any(c => !char.IsAsciiLetterOrDigit(c)))
            throw new AppError(404, "الرابط غير صالح");
        if (DateTimeOffset.UtcNow.ToUnixTimeSeconds() > exp) throw new AppError(410, "الرابط انتهى، اعمل QR جديد من الكمبيوتر");
        return (p[0], uid);
    }

    public record RelayTarget(string Key, string Label);
    public class RelayIn { public List<RelayTarget> Targets { get; set; } = new(); }

    [HttpPost("relay"), Authorize(Roles = Roles.Student)]
    public async Task<object> CreateRelay(RelayIn? b)
    {
        var root = Path.Combine(o.UploadDir, "relay");
        if (Directory.Exists(root))   // تنظيف الروابط القديمة
            foreach (var d in Directory.GetDirectories(root).Where(d => Directory.GetCreationTimeUtc(d) < DateTime.UtcNow.AddHours(-2)))
                try { Directory.Delete(d, true); } catch { /* ignore */ }
        var nonce = Guid.NewGuid().ToString("N");
        var exp = DateTimeOffset.UtcNow.AddMinutes(RelayMinutes).ToUnixTimeSeconds();
        var body = $"{nonce}.{exp}.{Me.Id}";
        Directory.CreateDirectory(RelayDir(nonce));
        var targets = (b?.Targets ?? new()).Take(20).Select(t => new RelayTarget(t.Key[..Math.Min(80, t.Key.Length)], t.Label[..Math.Min(120, t.Label.Length)])).ToList();
        await System.IO.File.WriteAllTextAsync(Path.Combine(RelayDir(nonce), "targets.txt"), JsonSerializer.Serialize(targets));
        return new { token = $"{body}.{sec.Sign($"relay:{body}")}", expires_in = RelayMinutes * 60 };
    }

    /// <summary>صفحة الموبايل: المستندات المطلوبة واللي اترفع منها.</summary>
    [HttpGet("relay/{token}"), AllowAnonymous]
    public object RelayInfo(string token)
    {
        var (nonce, _) = ParseRelay(token);
        var dir = RelayDir(nonce);
        var tf = Path.Combine(dir, "targets.txt");
        var targets = System.IO.File.Exists(tf) ? JsonSerializer.Deserialize<List<RelayTarget>>(System.IO.File.ReadAllText(tf))! : new();
        var done = Directory.Exists(dir) ? Directory.GetFiles(dir, "*.json").Select(f => JsonSerializer.Deserialize<RelayFile>(System.IO.File.ReadAllText(f))!.Key).ToHashSet() : new();
        return new { targets = targets.Select(t => new { key = t.Key, label = t.Label, done = done.Contains(t.Key) }) };
    }

    [HttpGet("relay/{token}/qr.png"), Authorize(Roles = Roles.Student)]
    public IActionResult RelayQr(string token)
    {
        var (_, uid) = ParseRelay(token);
        if (uid != Me.Id) throw new AppError(403, "مش مسموح");
        using var gen = new QRCodeGenerator();
        var png = new PngByteQRCode(gen.CreateQrCode($"{o.FrontendUrl.TrimEnd('/')}/m/upload/{token}", QRCodeGenerator.ECCLevel.M)).GetGraphic(8);
        return File(png, "image/png");
    }

    public record RelayFile(string Id, string Key, string Name, string Type);

    [HttpPost("relay/{token}/files"), AllowAnonymous, RequestSizeLimit(20 * 1024 * 1024)]
    public async Task<IActionResult> RelayUpload(string token, IFormFile file, [FromForm] string key)
    {
        var (nonce, _) = ParseRelay(token);
        if (string.IsNullOrWhiteSpace(key) || key.Length > 80) throw new AppError(422, "المستند غير محدد");
        var dir = RelayDir(nonce);
        Directory.CreateDirectory(dir);
        if (Directory.GetFiles(dir, "*.json").Length >= RelayMaxFiles) throw new AppError(429, "وصلت للحد الأقصى للملفات");
        if (file.Length > o.MaxUploadMb * 1024L * 1024) throw new AppError(413, $"الحد الأقصى {o.MaxUploadMb}MB");
        using var ms = new MemoryStream();
        await file.CopyToAsync(ms);
        var data = ms.ToArray();
        var kind = RequestsController.Sniff(data) ?? throw new AppError(415, "الأنواع المسموحة: PDF أو PNG أو JPG");
        var id = Guid.NewGuid().ToString("N")[..12];
        var name = Path.GetFileName(file.FileName ?? "file");
        await System.IO.File.WriteAllBytesAsync(Path.Combine(dir, id + ".bin"), data);
        await System.IO.File.WriteAllTextAsync(Path.Combine(dir, id + ".json"),
            JsonSerializer.Serialize(new RelayFile(id, key, name[..Math.Min(name.Length, 120)], kind.type)));
        return StatusCode(201, new { id });
    }

    [HttpGet("relay/{token}/files"), Authorize(Roles = Roles.Student)]
    public IEnumerable<object> RelayList(string token)
    {
        var (nonce, uid) = ParseRelay(token);
        if (uid != Me.Id) throw new AppError(403, "مش مسموح");
        var dir = RelayDir(nonce);
        if (!Directory.Exists(dir)) return Array.Empty<object>();
        return Directory.GetFiles(dir, "*.json").Select(f => JsonSerializer.Deserialize<RelayFile>(System.IO.File.ReadAllText(f))!)
            .Select(f => (object)new { id = f.Id, key = f.Key, name = f.Name, type = f.Type }).ToList();
    }

    [HttpGet("relay/{token}/files/{id}"), Authorize(Roles = Roles.Student)]
    public IActionResult RelayGet(string token, string id)
    {
        var (nonce, uid) = ParseRelay(token);
        if (uid != Me.Id || id.Any(c => !char.IsAsciiLetterOrDigit(c))) throw new AppError(403, "مش مسموح");
        var meta = Path.Combine(RelayDir(nonce), id + ".json");
        if (!System.IO.File.Exists(meta)) throw new AppError(404, "الملف غير موجود");
        var f = JsonSerializer.Deserialize<RelayFile>(System.IO.File.ReadAllText(meta))!;
        return File(System.IO.File.ReadAllBytes(Path.Combine(RelayDir(nonce), id + ".bin")), f.Type, f.Name);
    }
}
