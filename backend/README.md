# Backend: C# / ASP.NET Core 8

REST API and WebSocket server. JSON uses `snake_case` names, errors are returned as `{"detail": "..."}` with an Arabic message, and validation errors use status 422.

## Tools (all free)

| Tool | Used for |
|---|---|
| ASP.NET Core 8 (Controllers) | API, WebSocket and rate limiting |
| EF Core 8 + Npgsql | PostgreSQL (and SQLite for development and tests) |
| JwtBearer + BCrypt | Sign-in with versioned JWTs (logging out ends every session) and password hashing |
| ClosedXML | Importing Excel rosters and exporting reports |
| QuestPDF (Community) | Right-to-left Arabic PDFs: daily report and service certificate |
| QRCoder | QR codes for tickets and certificates |
| WebPush | Mobile notifications |
| Swashbuckle | API documentation at `/docs` |
| xUnit + WebApplicationFactory | Tests |

## Files by phase

| Phase | Files |
|---|---|
| 0 Setup | `Program.cs`, `Common/` (Cairo time, JSON, settings, national ID) |
| 1 Database | `Data/Entities.cs` (21 tables), `Data/AppDbContext.cs`, `Data/Migrations/` |
| 2 Accounts | `Controllers/AuthController.cs`, `Security/SecurityService.cs`, `Dtos/Validation.cs` |
| 3 Admin and import | `Controllers/AdminController.cs`, `Services/Importer.cs`, `Cli/Commands.cs` |
| 4 Booking and queue | `Services/QueueService.cs`, `Controllers/CatalogController.cs`, `Controllers/TicketsController.cs` |
| 5 Counters and display | `Controllers/CountersController.cs`, `Controllers/DisplayController.cs`, `Services/Realtime.cs` |
| 6 Requests and documents | `Controllers/RequestsController.cs`, `Controllers/ExtrasController.cs` (certificate, mobile upload), `Services/DocumentInspector.cs` |
| 7 Notifications | `Services/Notifier.cs` (in-app, WebSocket, email, mobile push), `Services/Sweeper.cs` |
| 8 Reports | `Services/StatsService.cs`, `Controllers/MiscController.cs`, `Controllers/PortalController.cs` |
| 9 AI | `Services/AiClient.cs`, which calls the Python service in `ai/` |

## Run

```bash
cd src/Scq.Api
dotnet run                                   # SQLite (scq.db), http://localhost:8000/docs
```

With PostgreSQL:

```bash
export ConnectionStrings__Default="Host=localhost;Database=scq;Username=scq;Password=scq"
dotnet run
```

Any setting can be changed with an environment variable, such as `Scq__GraceMinutes=5` or `Scq__AiUrl=http://localhost:8001`. The full list is in `Common/ScqOptions.cs`.
In production `Scq__NidPepper` and `Scq__JwtSecret` (at least 32 characters) are required, otherwise the server refuses to start.

## Commands

```bash
dotnet run -- cmd:migrate
dotnet run -- cmd:import-students ../../data/year1.xlsx 1     # once per academic year
dotnet run -- cmd:import-staff ../../data/staff.xlsx
dotnet run -- cmd:seed-catalog                                # 6 departments, 36 services and the counters
dotnet run -- cmd:seed-fake-staff 12                          # fake staff for testing (governorate code 99)
dotnet run -- cmd:train-wait-model                            # trains the wait-time model (needs the Python service)
dotnet run -- cmd:vapid-keys                                  # generates mobile push keys
```

## Tests

```bash
dotnet test                                                   # 53 tests, 7 integration tests skipped
SCQ_TEST_AI_URL=http://localhost:8001 dotnet test             # all 60, with the real Python service running
```

| File | Covers |
|---|---|
| `AuthTests.cs` | Registration, sign-in, lockout after 5 attempts, refresh, logout, password reset |
| `QueueTests.cs` | Numbering, priority, absence, grace period, transfer, kiosk, QR, WebSocket |
| `AdminRequestsTests.cs` | Catalog management, Excel import, requests and documents, reports, running without the AI service |
| `ScreensTests.cs` | Screens S01 to S20 |
| `DocumentGuideTests.cs` | Service catalog (36 services), in-request data, conditional documents and approvals |
| `ExtrasTests.cs` | Certificate and its verification, uploading from a phone |
| `PushTests.cs` | Mobile push subscription and delivery |
| `AiIntegrationTests.cs` | C# to Python: assistant, sentiment, congestion forecast, image quality, OCR of ID cards and receipts |
