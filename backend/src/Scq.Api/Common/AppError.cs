namespace Scq.Api;

/// <summary>خطأ منطقي برسالة عربية يتحول لرد JSON: {"detail": "..."}.</summary>
public class AppError(int status, string message) : Exception(message)
{
    public int Status { get; } = status;
}
