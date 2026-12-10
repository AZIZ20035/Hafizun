# Hafizun (حافظين)

An Arabic-first web platform for memorizing, revising and reciting the Quran. It listens
while the user recites, marks mistakes word by word in real time, and builds a
memorization and revision plan around the user's own goal.

Graduation project, Information Technology Institute (ITI), Assiut branch.

## Features

- **Plan wizard:** choose a goal (complete Quran, Juz Amma, a custom range or review only),
  practice days, pages per session and what is already memorized.
- **Live recitation:** the voice is streamed to a speech recognition service, and each word
  is marked as correct, wrong, missing or extra while the user recites.
- **Daily dashboard:** what to memorize and what to revise today.
- **Revision scheduling:** weekly review tasks are generated automatically, and missed
  sessions are tracked.
- **History:** every session with the pages, ayahs and words where mistakes happened.
- **AI feedback:** coaching notes after each session and a weekly reflection report.
- **Accounts:** registration, Google sign-in, password reset and profile settings.

## Tech stack

| Layer | Technologies |
|---|---|
| Backend | .NET 10, ASP.NET Core Minimal APIs, Entity Framework Core, SQL Server, SignalR, Hangfire |
| Frontend | Angular 18, TypeScript, Tailwind CSS, DaisyUI |
| Speech recognition | Python, FastAPI, PyTorch, Whisper (Tarteel model), as a separate service not included here |
| AI feedback | DeepSeek through an external AI gateway |

The backend is organized as vertical slices with CQRS. The frontend uses Angular signals
and a feature-folder structure.

## Repository layout

```
backend/    ASP.NET Core API, SignalR hub and tests
frontend/   Angular application
```

## Running locally

Requirements: .NET 10 SDK, SQL Server and Node.js.

### Backend

1. In `backend/src/Hafizun/Hafizun`, copy `appsettings.example.json` to `appsettings.json`.
2. Replace the `<...>` placeholders with your SQL Server connection string and email account.
3. Set these environment variables:

| Variable | Used for |
|---|---|
| `Jwt__Key` | Signing access tokens (a long random string) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in |
| `SBG_API_KEY` | AI feedback |

4. Run it:

```bash
dotnet run --project backend/src/Hafizun/Hafizun
```

Database migrations are applied at startup. Live recitation also needs the speech
recognition service at the address set in `RecitationAsr`.

### Frontend

```bash
cd frontend
npm install
npm start
```

The app opens at `http://localhost:4200`. The API address is set in
`src/environments/environment.ts`.

## Team

Khaled Ahmed Kamal, Mahmoud Salah Mahmoud, Omar Abdelrahman Abbas, Ahmed Mohamed Abdelaziz
and Mohamed Ramadan Elaraby.

Supervised by Ahmed Mamdouh Mohammed.
