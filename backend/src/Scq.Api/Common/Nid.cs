namespace Scq.Api;

/// <summary>استخراج تاريخ الميلاد والمحافظة من الرقم القومي المصري (قبل تجزئته).</summary>
public static class Nid
{
    static readonly Dictionary<string, string> Gov = new()
    {
        ["01"] = "القاهرة", ["02"] = "الإسكندرية", ["03"] = "بورسعيد", ["04"] = "السويس", ["11"] = "دمياط", ["12"] = "الدقهلية",
        ["13"] = "الشرقية", ["14"] = "القليوبية", ["15"] = "كفر الشيخ", ["16"] = "الغربية", ["17"] = "المنوفية", ["18"] = "البحيرة",
        ["19"] = "الإسماعيلية", ["21"] = "الجيزة", ["22"] = "بني سويف", ["23"] = "الفيوم", ["24"] = "المنيا", ["25"] = "أسيوط",
        ["26"] = "سوهاج", ["27"] = "قنا", ["28"] = "أسوان", ["29"] = "الأقصر", ["31"] = "البحر الأحمر", ["32"] = "الوادي الجديد",
        ["33"] = "مطروح", ["34"] = "شمال سيناء", ["35"] = "جنوب سيناء", ["88"] = "خارج الجمهورية",
    };

    public static bool Valid(string? s) => s != null && s.Length == 14 && s.All(char.IsAsciiDigit);

    public static (DateOnly? birth, string? gov) Parse(string nid)
    {
        int? century = nid[0] switch { '2' => 1900, '3' => 2000, _ => null };
        DateOnly? b = null;
        try { if (century.HasValue) b = new DateOnly(century.Value + int.Parse(nid[1..3]), int.Parse(nid[3..5]), int.Parse(nid[5..7])); }
        catch (ArgumentOutOfRangeException) { }
        return (b, Gov.GetValueOrDefault(nid[7..9]));
    }
}
