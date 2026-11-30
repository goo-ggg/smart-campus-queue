using System.Text.Json.Nodes;
using Microsoft.Extensions.Options;
using Scq.Api.Data;
using Scq.Api.Security;

namespace Scq.Api.Services;

/// <summary>فحص المستند المرفوع: جودة الصورة (AI-4) + القراءة الآلية (AI-6) من خدمة Python.
/// مقارنة الرقم القومي ببصمة الطالب تتم هنا في C#، ثم تُحذف الأرقام المرشحة فلا يُخزَّن أي رقم قومي.</summary>
public class DocumentInspector(IAiClient ai, SecurityService sec, IOptions<ScqOptions> opt)
{
    const string Mismatch = "الرقم القومي في المستند لا يطابق بيانات الطالب";
    const string Unreadable = "تعذّر قراءة الرقم القومي — يراجعه الموظف";

    public async Task<JsonObject> Inspect(byte[] data, string contentType, string? requiredDocName, Student student, double fee)
    {
        // مستند لشخص آخر (بطاقة ولي الأمر): لا نقارن الرقم القومي ببيانات الطالب
        var own = requiredDocName == null || !ArabicText.Norm(requiredDocName).Contains(ArabicText.Norm("ولي الأمر"));
        var r = await ai.AnalyzeDocument(data, contentType, requiredDocName, fee, checkNid: own, runOcr: opt.Value.EnableOcr);
        if (r == null)
            return new JsonObject { ["ok"] = true, ["issues"] = new JsonArray(), ["ai_unavailable"] = true };
        var quality = r["quality"]?.DeepClone() as JsonObject ?? new JsonObject();
        if (r["ocr"] is JsonObject ocr)
        {
            if (ocr["national_id"] is JsonObject nid)
            {
                var candidates = (ocr["nid_candidates"] as JsonArray)?.Select(x => x!.GetValue<string>()).ToList() ?? new();
                var match = candidates.Any(c => sec.HashNid(c) == student.NidHash);
                var issues = (ocr["issues"] as JsonArray)?.Select(x => x!.GetValue<string>()).ToList() ?? new();
                if (match)
                {
                    ocr["national_id"] = new JsonObject { ["status"] = "match" };
                    issues.RemoveAll(i => i == Mismatch || i == Unreadable);
                    if (ocr["doc_type"]?.GetValue<string>() == "other") ocr["doc_type"] = "national_id";
                }
                else if (candidates.Count > 0)
                    ocr["national_id"] = new JsonObject { ["status"] = "mismatch", ["read_last4"] = candidates[0][^4..] };
                ocr["issues"] = new JsonArray(issues.Select(i => (JsonNode)JsonValue.Create(i)!).ToArray());
            }
            if (!own) ocr.Remove("national_id");
            ocr.Remove("nid_candidates");   // لا نخزّن أي رقم قومي مقروء
            quality["ocr"] = ocr.DeepClone();
        }
        return quality;
    }
}
