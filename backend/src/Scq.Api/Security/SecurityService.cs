using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using Scq.Api.Data;

namespace Scq.Api.Security;

/// <summary>تشفير كلمات المرور (bcrypt)، بصمة الرقم القومي (SHA-256 + pepper)، ورموز الدخول (JWT).</summary>
public class SecurityService(IOptions<ScqOptions> opt)
{
    readonly ScqOptions o = opt.Value;
    public SymmetricSecurityKey Key => new(Encoding.UTF8.GetBytes(o.JwtSecret));

    /// <summary>الرقم القومي لا يُخزَّن أبدًا — فقط هذه البصمة.</summary>
    public string HashNid(string nid) => Sha256(o.NidPepper + nid.Trim());
    public static string Sha256(string s) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(s))).ToLowerInvariant();

    /// <summary>توقيع قصير لروابط عامة (التحقق من الشهادة، رفع الموبايل): محدش يقدر يزوّره من غير السر.</summary>
    public string Sign(string data)
    {
        using var h = new System.Security.Cryptography.HMACSHA256(System.Text.Encoding.UTF8.GetBytes(o.JwtSecret + "|links"));
        return Convert.ToBase64String(h.ComputeHash(System.Text.Encoding.UTF8.GetBytes(data)))
            .Replace('+', '-').Replace('/', '_').TrimEnd('=')[..22];
    }
    public bool CheckSign(string data, string sig) =>
        System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(System.Text.Encoding.UTF8.GetBytes(Sign(data)), System.Text.Encoding.UTF8.GetBytes(sig ?? ""));

    public static string HashPassword(string pw) => BCrypt.Net.BCrypt.HashPassword(pw);
    public static bool VerifyPassword(string pw, string hash)
    {
        try { return BCrypt.Net.BCrypt.Verify(pw, hash); } catch { return false; }
    }

    public string MakeToken(User u, string kind, bool remember = false)
    {
        var life = kind == "access" ? TimeSpan.FromMinutes(o.AccessMinutes)
                 : TimeSpan.FromDays(remember ? o.RememberDays : o.RefreshDays);
        var now = DateTime.UtcNow;
        var claims = new[]
        {
            new Claim("sub", u.Id.ToString()), new Claim("role", u.Role.ToString().ToLowerInvariant()),
            new Claim("type", kind), new Claim("ver", u.TokenVersion.ToString()), new Claim("rem", remember ? "1" : "0"),
            new Claim("iat", EpochTime.GetIntDate(now).ToString(), ClaimValueTypes.Integer64),
        };
        var token = new JwtSecurityToken(claims: claims, notBefore: now, expires: now + life,
            signingCredentials: new SigningCredentials(Key, SecurityAlgorithms.HmacSha256));
        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    /// <summary>يتحقق من التوقيع والانتهاء والنوع؛ يرجع null لو غير صالح.</summary>
    public ClaimsPrincipal? Read(string token, string kind)
    {
        try
        {
            var p = new JwtSecurityTokenHandler { MapInboundClaims = false }.ValidateToken(token, Params(), out _);
            return p.FindFirst("type")?.Value == kind ? p : null;
        }
        catch { return null; }
    }

    public TokenValidationParameters Params() => new()
    {
        ValidateIssuer = false, ValidateAudience = false, ValidateLifetime = true, ClockSkew = TimeSpan.Zero,
        IssuerSigningKey = Key, RoleClaimType = "role", NameClaimType = "sub",
    };

    public static (string raw, string hash) NewResetToken()
    {
        var raw = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        return (raw, Sha256(raw));
    }
}
