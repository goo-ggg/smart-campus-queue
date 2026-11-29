using System.Collections.Concurrent;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;

namespace Scq.Api.Services;

/// <summary>WebSocket بسيط بالغرف: dept:{id} لشاشة العرض، user:{id} لإشعارات المستخدم.
/// ملاحظة: داخل عملية واحدة؛ مع أكثر من نسخة من السيرفر يلزم Redis.</summary>
public class Realtime
{
    readonly ConcurrentDictionary<string, ConcurrentDictionary<WebSocket, byte>> rooms = new();

    public async Task Hold(string room, WebSocket ws, CancellationToken ct)
    {
        var set = rooms.GetOrAdd(room, _ => new());
        set[ws] = 0;
        var buf = new byte[1024];
        try
        {
            while (ws.State == WebSocketState.Open && !ct.IsCancellationRequested)
            {
                var r = await ws.ReceiveAsync(buf, ct);
                if (r.MessageType == WebSocketMessageType.Close) break;
            }
        }
        catch (Exception) { }
        finally { set.TryRemove(ws, out _); }
    }

    public async Task Broadcast(string room, object payload)
    {
        if (!rooms.TryGetValue(room, out var set)) return;
        var bytes = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(payload, Json.Options));
        foreach (var ws in set.Keys)
        {
            try { await ws.SendAsync(bytes, WebSocketMessageType.Text, true, CancellationToken.None); }
            catch { set.TryRemove(ws, out _); }
        }
    }
}
