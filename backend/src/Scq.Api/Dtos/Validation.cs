using System.ComponentModel.DataAnnotations;
using System.Text.RegularExpressions;

namespace Scq.Api.Dtos;

/// <summary>قواعد التحقق برسائل عربية (نفس نسخة Python).</summary>
public class NationalIdAttribute : ValidationAttribute
{
    public override bool IsValid(object? v) => v == null || Regex.IsMatch(v.ToString()!.Trim(), @"^\d{14}$");
    public override string FormatErrorMessage(string name) => "الرقم القومي يجب أن يكون 14 رقمًا";
}

public class PasswordAttribute : ValidationAttribute
{
    public override bool IsValid(object? v) =>
        v is string s && s.Length >= 8 && Regex.IsMatch(s, @"\d") && Regex.IsMatch(s, @"[A-Za-z؀-ۿ]");
    public override string FormatErrorMessage(string name) => "كلمة المرور 8 أحرف على الأقل وتحتوي على حرف ورقم";
}

public class OptionalEmailAttribute : ValidationAttribute
{
    public override bool IsValid(object? v) => v is null || v is "" || Regex.IsMatch(v.ToString()!.Trim(), @"^[^@\s]+@[^@\s]+\.[^@\s]+$");
    public override string FormatErrorMessage(string name) => "بريد إلكتروني غير صالح";
}

public class EgyptPhoneAttribute : ValidationAttribute
{
    public override bool IsValid(object? v) => v is null || v is "" ||
        Regex.IsMatch(Regex.Replace(v.ToString()!, @"[\s-]", ""), @"^((\+?20)?0?1[0125]\d{8}|0\d{8,9})$");
    public override string FormatErrorMessage(string name) => "رقم هاتف غير صالح";
}

public static class Norm
{
    public static string? Email(string? e) => string.IsNullOrWhiteSpace(e) ? null : e.Trim().ToLowerInvariant();
}
