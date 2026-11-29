using Microsoft.AspNetCore.Mvc;
using Scq.Api.Data;
using Scq.Api.Services;

namespace Scq.Api.Controllers;

/// <summary>أساس كل المتحكمات: المستخدم الحالي، وحفظ ثم إرسال الإشعارات.</summary>
[ApiController]
public abstract class ApiController : ControllerBase
{
    protected User Me => (User)HttpContext.Items["user"]!;

    protected async Task Commit(AppDbContext db, Dispatcher dispatcher)
    {
        await db.SaveChangesAsync();
        dispatcher.Flush();
    }

    protected static T Found<T>(T? x, string msg = "غير موجود") where T : class =>
        x ?? throw new AppError(404, msg);
}
