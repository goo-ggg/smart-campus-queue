# Smart Campus Queue

A smart queue management system for student affairs services.
Graduation project, Faculty of Specific Education, Mansoura University.

**Live site:** https://smart-campus-queue-cuie.vercel.app

Students book a turn online, follow the queue live and upload their documents before they arrive. Staff call, serve and transfer tickets from their counter, and managers get reports and control over departments, counters and working hours.

## Screenshots

The interface is in Arabic. All names and data shown are made up.

### Student

<table>
<tr><td align="center" width="50%"><img src="docs/screenshots/landing.jpg" alt="Landing page"><br><sub>Landing page</sub></td><td align="center" width="50%"><img src="docs/screenshots/login.jpg" alt="Sign in"><br><sub>Sign in</sub></td></tr>
<tr><td align="center" width="50%"><img src="docs/screenshots/register.jpg" alt="Create an account"><br><sub>Create an account</sub></td><td align="center" width="50%"><img src="docs/screenshots/home.jpg" alt="Home: live ticket and queue position"><br><sub>Home: live ticket and queue position</sub></td></tr>
<tr><td align="center" width="50%"><img src="docs/screenshots/services.jpg" alt="Choose a department"><br><sub>Choose a department</sub></td><td align="center" width="50%"><img src="docs/screenshots/subservices.jpg" alt="Choose a service"><br><sub>Choose a service</sub></td></tr>
<tr><td align="center" width="50%"><img src="docs/screenshots/documents.jpg" alt="Upload documents, or send them from a phone by QR"><br><sub>Upload documents, or send them from a phone by QR</sub></td><td align="center" width="50%"><img src="docs/screenshots/booking.jpg" alt="Pick an appointment, or book instantly"><br><sub>Pick an appointment, or book instantly</sub></td></tr>
<tr><td align="center" width="50%"><img src="docs/screenshots/ticket.jpg" alt="Ticket with QR code"><br><sub>Ticket with QR code</sub></td><td align="center" width="50%"><img src="docs/screenshots/requests.jpg" alt="Track requests and download the certificate"><br><sub>Track requests and download the certificate</sub></td></tr>
<tr><td align="center" width="50%"><img src="docs/screenshots/profile.jpg" alt="Profile"><br><sub>Profile</sub></td><td align="center" width="50%"><img src="docs/screenshots/certificate.jpg" alt="Service certificate (PDF) with a verification QR"><br><sub>Service certificate (PDF) with a verification QR</sub></td></tr>
</table>

### Staff

<table>
<tr><td align="center" width="50%"><img src="docs/screenshots/staff-home.jpg" alt="Home"><br><sub>Home</sub></td><td align="center" width="50%"><img src="docs/screenshots/queue.jpg" alt="Queue management"><br><sub>Queue management</sub></td></tr>
<tr><td align="center" width="50%"><img src="docs/screenshots/staff-requests.jpg" alt="Document review"><br><sub>Document review</sub></td><td align="center" width="50%"><img src="docs/screenshots/performance.jpg" alt="Counter performance"><br><sub>Counter performance</sub></td></tr>
<tr><td align="center" width="50%"><img src="docs/screenshots/daily.jpg" alt="Daily statistics"><br><sub>Daily statistics</sub></td><td align="center" width="50%"><img src="docs/screenshots/display.jpg" alt="Public display screen"><br><sub>Public display screen</sub></td></tr>
</table>

### Admin

<table>
<tr><td align="center" width="50%"><img src="docs/screenshots/admin-overview.jpg" alt="Overview and Excel export"><br><sub>Overview and Excel export</sub></td><td align="center" width="50%"><img src="docs/screenshots/admin-staff.jpg" alt="Staff approvals"><br><sub>Staff approvals</sub></td></tr>
<tr><td align="center" width="50%"><img src="docs/screenshots/admin-hours.jpg" alt="Working hours and holidays"><br><sub>Working hours and holidays</sub></td><td align="center" width="50%"><img src="docs/screenshots/admin-counters.jpg" alt="Counters"><br><sub>Counters</sub></td></tr>
</table>

### Mobile

<table>
<tr><td align="center" width="33%"><img src="docs/screenshots/mobile-home.jpg" alt="Student home"><br><sub>Student home</sub></td><td align="center" width="33%"><img src="docs/screenshots/mobile-ticket.jpg" alt="Ticket"><br><sub>Ticket</sub></td><td align="center" width="33%"><img src="docs/screenshots/mobile-upload.jpg" alt="Document upload by QR"><br><sub>Document upload by QR</sub></td></tr>
<tr><td align="center" width="33%"><img src="docs/screenshots/mobile-verify.jpg" alt="Certificate verification"><br><sub>Certificate verification</sub></td><td align="center" width="33%"><img src="docs/screenshots/mobile-queue.jpg" alt="Staff queue"><br><sub>Staff queue</sub></td><td align="center" width="33%"><img src="docs/screenshots/mobile-scan.jpg" alt="Scanned ticket"><br><sub>Scanned ticket</sub></td></tr>
</table>

## Project structure

```
smart-campus-queue/
├── backend/             API server: C# (ASP.NET Core 8, EF Core, PostgreSQL), 60 xUnit tests
├── ai/                  AI service: Python (scikit-learn, OpenCV, Tesseract), 18 pytest tests
├── frontend/            Web app: React + Vite, deployed on Vercel
├── docs/book/           Project book (PDF and its source, in Arabic)
└── docker-compose.yml   Runs the database, AI service and API with one command
```

```
 frontend (React)  ──HTTP/WebSocket──▶  backend (C#, :8000)  ──HTTP──▶  ai (Python, :8001)
                                              │
                                              ▼
                                       PostgreSQL (:5432)
```

| Part | Language | Responsibility |
|---|---|---|
| [`backend/`](backend/README.md) | C# | Accounts and roles, queue and tickets, counters, requests and documents, notifications, reports (Excel/PDF), display screen |
| [`ai/`](ai/README.md) | Python | Six components: wait-time prediction, congestion forecast, Arabic assistant, image quality, sentiment analysis, document reading (OCR) |
| [`frontend/`](frontend/README.md) | JavaScript | Student, staff and admin pages, plus the public display screen |

If the AI service is down, the backend keeps working: it uses a simple rule for wait times, the assistant returns a fallback message, and documents are uploaded without automatic checks.

## Service catalog

The catalog follows the college's student services document guide: 6 departments and 36 services. Each document has a requirement level (mandatory, conditional or optional) and a method (file upload, data typed in the request, issued by the system, or electronic approval). It is created with `cmd:seed-catalog`, and fees are set by the admin.

There is no online payment gateway yet. Payments are recorded manually, either with a reference number or as cash.

## Run with Docker

```bash
cp .env.example .env        # then set Scq__NidPepper and Scq__JwtSecret to long random values
docker compose up -d --build
```

The API and its documentation open at http://localhost:8000/docs. The AI service runs inside the Docker network and is not exposed to the host.

Generate a random secret with `openssl rand -hex 32`. To run the web app, see [`frontend/README.md`](frontend/README.md).

## Run without Docker

```bash
# 1) AI service
cd ai && pip install -e ".[service,test]" && uvicorn service.main:app --port 8001

# 2) Backend, in a second terminal (uses SQLite by default)
cd backend/src/Scq.Api && dotnet run           # http://localhost:8000/docs

# 3) Frontend, in a third terminal
cd frontend && npm install && npm run dev      # http://localhost:5173
```

## Tests

```bash
cd ai && pytest -q                                              # 18 tests
cd backend && dotnet test                                       # 53 tests (7 AI integration tests are skipped)
SCQ_TEST_AI_URL=http://localhost:8001 dotnet test               # all 60, with the real Python service running
```

## Privacy

- National IDs are never stored. Only a SHA-256 fingerprint with a secret pepper and the last 4 digits are kept.
- Student and staff rosters (Excel) are not in this repository because they contain national IDs. Place them in `backend/data/` manually.
- The public display screen shows ticket numbers only, with no names.

## Deployment

1. **Database:** create a PostgreSQL project (for example on Neon) and copy the connection string in Npgsql format:
   `Host=...;Database=...;Username=...;Password=...;SSL Mode=Require`.
2. **Backend:** deploy to any host that supports Docker or ASP.NET Core 8. For Docker hosts such as Render, set the Dockerfile path to `backend/Dockerfile` and the build context to `.`. Environment variables:

   | Variable | Value |
   |---|---|
   | `ConnectionStrings__Default` | PostgreSQL connection string |
   | `Scq__JwtSecret` | Long secret text (32+ characters) |
   | `Scq__NidPepper` | Fixed secret text. **Never change it after importing students** |
   | `Scq__AutoMigrate` | `true` |
   | `Scq__AutoSeed` | `true` (creates departments and services on first run) |
   | `Scq__BootstrapAdminNid` / `Scq__BootstrapAdminPassword` | National ID (14 digits) and password (8+ characters) of the first admin |
   | `Scq__CorsOrigins` / `Scq__FrontendUrl` | URL of the web app |
   | `Scq__AiUrl` | Optional, URL of the AI service |
   | `PORT` | `8000` (Docker hosts) |

3. **Frontend on Vercel:** set Root Directory to `frontend` and `VITE_API_URL` to the backend's HTTPS URL.
4. Sign in as the admin and upload the student and staff rosters from `/admin/import`.
5. Once the first admin works, remove `Scq__BootstrapAdminPassword` from the settings.
