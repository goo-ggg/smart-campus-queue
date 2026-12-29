# Frontend: React + Vite

The web app for students, staff and admins. It talks to the ASP.NET Core backend through `src/api.js`.

## Run locally

```bash
cd frontend
npm install
npm run dev          # http://localhost:5173 (requests to /api are proxied to http://localhost:8000)
```

Start the backend first, from the project root: `cd backend/src/Scq.Api && dotnet run`. Then prepare the data with
`dotnet run -- cmd:seed-catalog` and import a student roster with `dotnet run -- cmd:import-students file.xlsx 1`.

## Deploy to Vercel

1. Import the repository and set **Root Directory** to `frontend` (framework: Vite).
2. Add the environment variable `VITE_API_URL` with the backend's **HTTPS** URL, such as `https://api.example.com`.
3. On the backend, set `Scq__CorsOrigins` to the Vercel site URL and restart it.

## Browser tests (Playwright)

```bash
npm i -D playwright && npx playwright install chromium
node e2e/student.cjs      # register, sign in, services, documents, appointment, ticket, home
node e2e/employee.cjs     # staff sign-in, queue, call, finish
E2E_DB=<backend SQLite file> node e2e/features.cjs     # instant booking, profile, password reset, staff pages
```

They need a running backend with test data: the catalog, student `T9001` and a staff member. The national IDs in the scripts are fake.

## Features

- **Accounts:** student and staff registration, sign-in, and password reset by email link (`/reset-password?token=`).
- **Booking:** services, appointments and counters, document upload (from the computer or a phone by QR), instant booking while the department is open, ticket with QR.
- **Student pages:** live ticket, wait times, requests, certificate download, profile, mobile notifications.
- **Staff pages:** queue (call, finish, absent, priority, transfer), QR scanning, document review, performance, daily statistics, technical support.
- **Admin panel:** overview and Excel export, staff approvals, working hours and holidays, counters, complaints and support, roster import.
- **Public pages:** queue display screen and certificate verification.

## Notes

Password reset needs an email address on the account, SMTP settings on the backend (`Scq__SmtpHost` and the related settings), and `Scq__FrontendUrl` set to the site URL.
