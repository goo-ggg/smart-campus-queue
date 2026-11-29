using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Scq.Api.Services;

/// <summary>الباك إند (C#) لا يحتوي أي ذكاء اصطناعي؛ يكلّم خدمة Python (مجلد ai/) عبر HTTP.
/// لو الخدمة متوقفة: نرجع null ويستخدم النظام البديل (القاعدة البسيطة للانتظار، ولا قراءة آلية للمستندات).</summary>
public interface IAiClient
{
    Task<double?> PredictWait(int serviceId, double avgMinutes, int ahead, int openCounters, DateTime whenLocal);
    Task<JsonNode?> TrainWait(IEnumerable<object> rows);
    Task<JsonNode?> Forecast(object body);
    Task<JsonNode?> Assistant(object body);
    Task<JsonNode?> Sentiment(string text, int? stars);
    Task<JsonObject?> AnalyzeDocument(byte[] data, string contentType, string? requiredDocName, double? fee, bool checkNid, bool runOcr);
}

public class HttpAiClient(HttpClient http, ILogger<HttpAiClient> log) : IAiClient
{
    static DateTime downUntil = DateTime.MinValue;   // لا نعيد المحاولة كل طلب لو الخدمة متوقفة

    async Task<JsonNode?> Post(string path, object body, TimeSpan? timeout = null)
    {
        if (DateTime.UtcNow < downUntil) return null;
        try
        {
            using var cts = new CancellationTokenSource(timeout ?? TimeSpan.FromSeconds(10));
            var r = await http.PostAsJsonAsync(path, body, Json.Options, cts.Token);
            if (!r.IsSuccessStatusCode) { log.LogWarning("AI {Path} → {Code}", path, (int)r.StatusCode); return null; }
            return JsonNode.Parse(await r.Content.ReadAsStringAsync(cts.Token));
        }
        catch (Exception e)
        {
            log.LogWarning("AI service unavailable: {Msg}", e.Message);
            downUntil = DateTime.UtcNow.AddSeconds(30);
            return null;
        }
    }

    public async Task<double?> PredictWait(int serviceId, double avgMinutes, int ahead, int openCounters, DateTime whenLocal)
    {
        if (ahead == 0) return null;   // القاعدة تكفي
        var r = await Post("/wait/predict", new { service_id = serviceId, avg_minutes = avgMinutes, ahead, open_counters = openCounters,
            when = whenLocal.ToString("yyyy-MM-ddTHH:mm:ss") }, TimeSpan.FromSeconds(2));
        return r?["minutes"]?.GetValueKind() == JsonValueKind.Number ? r["minutes"]!.GetValue<double>() : null;
    }

    public Task<JsonNode?> TrainWait(IEnumerable<object> rows) => Post("/wait/train", new { rows }, TimeSpan.FromMinutes(5));
    public Task<JsonNode?> Forecast(object body) => Post("/forecast", body);
    public Task<JsonNode?> Assistant(object body) => Post("/assistant", body);
    public Task<JsonNode?> Sentiment(string text, int? stars) => Post("/sentiment", new { text, stars }, TimeSpan.FromSeconds(3));

    public async Task<JsonObject?> AnalyzeDocument(byte[] data, string contentType, string? requiredDocName, double? fee, bool checkNid, bool runOcr)
    {
        if (DateTime.UtcNow < downUntil) return null;
        try
        {
            using var form = new MultipartFormDataContent
            {
                { new ByteArrayContent(data), "file", "upload" },
                { new StringContent(contentType), "content_type" },
                { new StringContent(checkNid ? "true" : "false"), "check_nid" },
                { new StringContent(runOcr ? "true" : "false"), "run_ocr" },
            };
            if (requiredDocName != null) form.Add(new StringContent(requiredDocName), "required_doc_name");
            if (fee is > 0) form.Add(new StringContent(fee.Value.ToString(System.Globalization.CultureInfo.InvariantCulture)), "fee");
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(60));
            var r = await http.PostAsync("/documents/analyze", form, cts.Token);
            if (!r.IsSuccessStatusCode) return null;
            return JsonNode.Parse(await r.Content.ReadAsStringAsync(cts.Token)) as JsonObject;
        }
        catch (Exception e)
        {
            log.LogWarning("AI document analysis unavailable: {Msg}", e.Message);
            downUntil = DateTime.UtcNow.AddSeconds(30);
            return null;
        }
    }
}
