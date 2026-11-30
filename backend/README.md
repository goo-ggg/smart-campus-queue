# الخادم (Backend) — C# / ASP.NET Core 8

نفس واجهات (API) النسخة السابقة بالضبط: نفس المسارات، JSON بأسماء `snake_case`، الأخطاء `{"detail": "..."}` بالعربي،
وأخطاء التحقق برمز 422 — يعني الواجهة الأمامية لا تتغير.

## الأدوات (كلها مجانية ومفتوحة المصدر)
| الأداة | الاستخدام |
|---|---|
| ASP.NET Core 8 (Controllers) | الواجهات + WebSocket + تحديد معدل الطلبات |
| EF Core 8 + Npgsql | قاعدة البيانات PostgreSQL (و SQLite للتجربة والاختبارات) |
| JwtBearer + BCrypt | الدخول: JWT برقم إصدار (الخروج يبطل كل الجلسات) + تشفير كلمات المرور |
| ClosedXML | استيراد كشوف Excel وتصدير التقارير |
| QuestPDF (Community) | تقرير اليوم PDF بالعربي (من اليمين لليسار) |
| QRCoder | QR التذكرة |
| Swashbuckle | توثيق الواجهات على `/docs` |
| xUnit + WebApplicationFactory | الاختبارات |

## الملفات ← المراحل
| المرحلة | الملفات |
|---|---|
| 0 الأساس | `Program.cs`، `Common/` (الوقت بتوقيت القاهرة، JSON، الإعدادات، الرقم القومي) |
| 1 قاعدة البيانات | `Data/Entities.cs` (21 جدول)، `Data/AppDbContext.cs`، `Data/Migrations/` |
| 2 الحسابات | `Controllers/AuthController.cs`، `Security/SecurityService.cs`، `Dtos/Validation.cs` |
| 3 الإدارة والاستيراد | `Controllers/AdminController.cs`، `Services/Importer.cs`، `Cli/Commands.cs` |
| 4 الحجز والطابور | `Services/QueueService.cs`، `Controllers/CatalogController.cs`، `Controllers/TicketsController.cs` |
| 5 الشبابيك والعرض | `Controllers/CountersController.cs`، `Controllers/DisplayController.cs`، `Services/Realtime.cs` |
| 6 الطلبات والمستندات | `Controllers/RequestsController.cs`، `Services/DocumentInspector.cs` |
| 7 الإشعارات | `Services/Notifier.cs` (داخل التطبيق + WebSocket + بريد)، `Services/Sweeper.cs` |
| 8 التقارير | `Services/StatsService.cs`، `Controllers/MiscController.cs`، `Controllers/PortalController.cs` |
| 9 الذكاء الاصطناعي | `Services/AiClient.cs` ← خدمة Python في `ai/` |

## التشغيل
```bash
cd src/Scq.Api
dotnet run                                   # SQLite (scq.db) — http://localhost:8000/docs
```
مع PostgreSQL:
```bash
export ConnectionStrings__Default="Host=localhost;Database=scq;Username=scq;Password=scq"
dotnet run
```
أي إعداد يتغير بمتغير بيئة: `Scq__GraceMinutes=5`، `Scq__AiUrl=http://localhost:8001`… (القائمة في `Common/ScqOptions.cs`).
في الإنتاج لازم `Scq__NidPepper` و `Scq__JwtSecret` (32 حرفًا على الأقل)، وإلا الخادم يرفض يشتغل.

## أوامر سطر الأوامر
```bash
dotnet run -- cmd:migrate
dotnet run -- cmd:import-students ../../data/year1.xlsx 1     # لكل فرقة
dotnet run -- cmd:import-staff ../../data/staff.xlsx
dotnet run -- cmd:seed-catalog                                # 6 أقسام و36 خدمة من دليل المستندات + الشبابيك
dotnet run -- cmd:seed-fake-staff 12                          # موظفون وهميون للتجربة (كود محافظة 99)
dotnet run -- cmd:train-wait-model                            # تدريب موديل الانتظار (خدمة Python)
```

## الاختبارات
```bash
dotnet test                                                   # 49 اختبار + 7 تكامل تتخطى
SCQ_TEST_AI_URL=http://localhost:8001 dotnet test             # الـ 56 مع خدمة Python الحقيقية
```
| الملف | يغطي |
|---|---|
| `AuthTests.cs` | التسجيل، الدخول، القفل بعد 5 محاولات، التجديد، الخروج، استعادة كلمة المرور |
| `QueueTests.cs` | الترقيم، الأولوية، الغياب، المهلة، التحويل، الكشك، QR، WebSocket |
| `AdminRequestsTests.cs` | إدارة الكتالوج، استيراد Excel، الطلبات والمستندات، التقارير، عمل النظام بدون خدمة AI |
| `ScreensTests.cs` | مطابقة الشاشات S01–S20 (`docs/SCREENS-MATRIX.md`) |
| `DocumentGuideTests.cs` | كتالوج دليل المستندات (36 خدمة)، البيانات داخل الطلب، المستندات المشروطة والاعتمادات |
| `AiIntegrationTests.cs` | C# ↔ Python: المساعد، المشاعر، توقع الزحام، جودة الصورة، OCR البطاقة والإيصال |
