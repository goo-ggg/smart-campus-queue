using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Scq.Api;

/// <summary>JSON بأسماء snake_case (نفس نسخة Python) حتى تظل مواصفات الواجهة كما هي.</summary>
public static class Json
{
    public static readonly JsonSerializerOptions Options = Configure(new JsonSerializerOptions());

    public static string Snake(Enum e) => JsonNamingPolicy.SnakeCaseLower.ConvertName(e.ToString());

    public static JsonSerializerOptions Configure(JsonSerializerOptions o)
    {
        o.PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower;
        o.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.SnakeCaseLower));
        o.Converters.Add(new TimeOnlyFlexible());
        o.Converters.Add(new UtcDateTime());
        o.Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping;   // العربية تظهر كما هي
        o.DefaultIgnoreCondition = JsonIgnoreCondition.Never;
        return o;
    }
}

/// <summary>الوقت يُقبل "09:00" أو "09:00:00" (الواجهة ترسل ساعة:دقيقة)، ويُكتب "09:00:00" مثل Python.</summary>
public class TimeOnlyFlexible : JsonConverter<TimeOnly>
{
    static readonly string[] Formats = { "HH:mm", "HH:mm:ss", "H:mm", "HH:mm:ss.FFFFFFF" };
    public override TimeOnly Read(ref Utf8JsonReader r, Type t, JsonSerializerOptions o) =>
        TimeOnly.TryParseExact(r.GetString(), Formats, System.Globalization.CultureInfo.InvariantCulture,
            System.Globalization.DateTimeStyles.None, out var v) ? v : throw new JsonException("صيغة الوقت HH:MM");
    public override void Write(Utf8JsonWriter w, TimeOnly v, JsonSerializerOptions o) => w.WriteStringValue(v.ToString("HH:mm:ss"));
}

/// <summary>كل أوقات النظام مخزنة UTC؛ القاعدة بترجعها بدون نوع فبنكتبها دايمًا بـ Z علشان المتصفح يحوّلها لتوقيت القاهرة صح.</summary>
public class UtcDateTime : JsonConverter<DateTime>
{
    public override DateTime Read(ref Utf8JsonReader r, Type t, JsonSerializerOptions o) => r.GetDateTime();
    public override void Write(Utf8JsonWriter w, DateTime v, JsonSerializerOptions o) =>
        w.WriteStringValue(v.Kind == DateTimeKind.Local ? v.ToUniversalTime() : DateTime.SpecifyKind(v, DateTimeKind.Utc));
}
