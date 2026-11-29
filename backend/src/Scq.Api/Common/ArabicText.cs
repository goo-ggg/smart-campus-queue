using System.Text.RegularExpressions;

namespace Scq.Api;

/// <summary>توحيد الكتابة العربية للبحث (نفس دالة norm في مكتبة scq_ai).</summary>
public static partial class ArabicText
{
    [GeneratedRegex("[ؐ-ًؚ-ٰٟـ]")] private static partial Regex Tashkeel();
    [GeneratedRegex("[إأآٱا]")] private static partial Regex Alef();
    [GeneratedRegex(@"[^\w\s]")] private static partial Regex Punct();
    [GeneratedRegex(@"\s+")] private static partial Regex Spaces();

    public static string Norm(string? s)
    {
        s = Tashkeel().Replace(s ?? "", "");
        s = Alef().Replace(s, "ا").Replace('ة', 'ه').Replace('ى', 'ي').Replace('ؤ', 'و').Replace('ئ', 'ي');
        s = Punct().Replace(s.ToLowerInvariant(), " ");
        return Spaces().Replace(s, " ").Trim();
    }
}
