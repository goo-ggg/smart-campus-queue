using Scq.Api.Data;

namespace Scq.Api.Services;

/// <summary>سجل تدقيق لكل عملية حساسة (من فعل ماذا ومتى ومن أي IP).</summary>
public class Audit(AppDbContext db, IHttpContextAccessor http)
{
    public void Log(User? actor, string action, string entity, object? entityId = null, string? detail = null) =>
        db.AuditLogs.Add(new AuditLog
        {
            ActorId = actor?.Id, Action = action, Entity = entity, EntityId = entityId?.ToString(),
            Detail = string.IsNullOrEmpty(detail) ? null : detail[..Math.Min(500, detail.Length)],
            Ip = http.HttpContext?.Connection.RemoteIpAddress?.ToString(),
        });
}
