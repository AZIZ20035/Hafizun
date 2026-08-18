# AI_CONTEXT_BACKEND.md — Hafizun Backend Reference

> **Purpose:** Primary AI-readable reference for the Hafizun backend. Read this before starting any backend task. Do not rewrite from assumptions — use the codebase as truth.
>
> **Last inspected:** 2026-08-17 | **Runtime:** .NET 10 / ASP.NET Core Minimal APIs

---

## 1. Backend Overview

Hafizun is an Arabic Quran memorization, revision, and recitation companion app. The backend is a RESTful and real-time API that:

- **Authenticates and manages users:** Identity (email/password + email confirmation + Google OAuth), JWT tokens with hashed refresh token rotation, user profile updates (including avatar uploads), onboarding tour tracking, and current active plan selection.
- **Serves Quran domain data:** Metadata (Surahs, Juz), full Surah listings, Juz-to-Surah breakdowns, word-by-word Ayah details, and page metadata.
- **Analyzes Quranic Mutashabihat:** Queries matching/repeated Quranic phrases at both ayah and page levels against a dedicated SQLite database (`mutashabihat.sqlite`).
- **Manages memorization & revision plans:** Full CRUD lifecycle for custom plans (Create, List, Details, Edit, Soft Delete, Paginated Review Tasks, and Per-Page Historical Mistakes) with automatic session chunking and review task distribution.
- **Evaluates real-time Quran recitation (Live & Free):**
  - **Live Plan Recitation:** Sessions tied directly to active plan tasks (Memorization Sessions or Near/Far Review Tasks), loading page word bounds from `page_metadata` and Imlaei orthography from `ImlaeiDbContext`, auto-completing plan items upon passing (accuracy ≥ 90%), triggering 7 NearReview tasks creation on memorization pass, persisting session analytics & mistake snapshots (`RecitationResult` & `RecitationWordResult`), linking/updating `Report` entities upon re-recite, and orchestrating AI coaching feedback.
  - **Free Recitation:** Ad-hoc recitation sessions for specific Surah/Ayah ranges.
  - **Live Audio Streaming:** SignalR WebSockets connecting to an external Python ASR service (FastAPI/WebSocket), streaming `pcm_f32le` audio chunks, performing real-time word evaluation via `LockedTranscriptAligner` and `LockedSpokenWordAdapter`, Levenshtein distance matching, and state tracking.
- **Integrates AI Insights & Reflections:** Connects to an external AI service (`deepseek.v3.2` via ITI AI gateway) to generate:
  1. Real-time post-session coaching comments and reflections (`Report`), linked 1-to-1 to `RecitationResult` (updated upon re-recite).
  2. Weekly/general reflection reports (`GeneralReport`, cached for 7 days) detailing session trends, revision accuracy, strengths, focus areas, and next-week advice (`GET /api/plans/{planId}/reflection-report`).
- **Serves Detailed Task Results:** `GET /api/plans/tasks/{taskId}/result` returns the latest recitation result, mistake coordinates, and AI coaching report for any memorization session or review task.
- **Enforces API Rate Limiting:** Global sliding window rate limiter (50 req / 10s per user/IP with `Retry-After: 10`) plus a dedicated fixed-window policy for forgot-password (5 req / 15 min per IP).
- **Runs background automation:** Nightly Hangfire jobs: (1) batch-generate weekly review tasks per active plan (`WeeklyTasksJob` at 00:00 Egypt time), (2) daily expiry job that detects missed memorization session deadlines, decrements the plan's `ConsecutiveAbsenceBalance`, reschedules the same session, or closes the plan at -3 (`ProcessExpiredMemorizationSessionsJob` at 00:05 Egypt time). Plus periodic refresh token cleanup (`RefreshTokenCleanupService`).

**Frontend:** Angular SPA on `http://localhost:4200`. Backend CORS policy (`FrontendPolicy`) supports `http://localhost:4200` with credentials enabled for SignalR.

### Major Domains Summary

| Domain | Status | Notes |
|---|---|---|
| Authentication (Register, Login, Refresh, Logout, Forgot/Reset Password, Email Confirm, Resend Confirm) | 🟢 Implemented | Identity + JWT (15-min) + SHA-256 refresh tokens |
| Google OAuth (Login, Register, Callbacks, Exchange) | 🟢 Implemented | Env var / config credentials, `/signin-google` callback |
| Profile Management (Details, Edit, Avatar Upload, Onboarding Flags, Set Current Plan) | 🟢 Implemented | Avatar stored in `wwwroot/uploads/profile-images/` |
| Quran Metadata & Ayahs (Surahs, Ayahs with Words, Juz-to-Surah mapping, PageMetadata) | 🟢 Implemented | SQLite-backed read-only metadata (`quran-metadata.sqlite`) |
| Quran Imlaei Orthography (Imlaei Words & Locations) | 🟢 Implemented | SQLite-backed read-only database (`imlaei.sqlite` / `ImlaeiDbContext`) for phonetic comparison |
| Quran Mutashabihat (Ayah and Page phrase match queries) | 🟢 Implemented | SQLite database (`mutashabihat.sqlite`) seeded from JSON seed data |
| Plan Management (Create, List, Details, Edit, Delete, Paginated Review Tasks) | 🟢 Implemented | Full CRUD, transactional orchestration, soft deletes |
| Plan Task Results API (`GET /api/plans/tasks/{taskId}/result`) | 🟢 Implemented | Fetches latest recitation analytics, word mistakes, and linked AI report |
| Review Task Mistakes by Page (`GET /api/plans/review-tasks/{taskId}/mistakes`) | 🟢 Implemented | Cross-session user mistakes grouped by page/ayah, with `CurrentPlanId` and `IsCurrentPlan` |
| Free Recitation (Session start/end without plan task linkage) | 🟢 Implemented | In-memory evaluation and streaming, supports `durationSeconds` |
| Live Plan Recitation (Task-bound session start/end + persistence + task completion) | 🟢 Implemented | Page-driven word loading, `RecitationResult` & `RecitationWordResult` persistence, task status updates, triggers NearReview on pass |
| AI Service & Session Reflections / Reports | 🟢 Implemented | `IAiService` via ITI gateway (`deepseek.v3.2`), `Report` (session-level), `GeneralReport` (7-day cached weekly plan report) |
| Real-Time ASR Streaming (SignalR Hub + Python WebSocket) | 🟢 Implemented | `/hubs/recitation` streaming `pcm_f32le` audio chunks, evaluated via `LockedTranscriptAligner` & `LockedSpokenWordAdapter` |
| Background Automation (Weekly review tasks, expiry processing, token cleanup) | 🟢 Implemented | Hangfire batch job (100 plans/batch), daily expiry job at 00:05 Egypt time, hosted cleanup service |
| Memorization Session Scheduling (availability, expiry, absence tracking, plan closure) | 🟢 Implemented | `AvailableAt`/`ExpireAt` on sessions; `IsFirstAttemptWindow` strict same-day enforcement; `ConsecutiveAbsenceBalance` on plans; `PlanStatus.Closed` |
| API Rate Limiting | 🟢 Implemented | Global sliding window (50 req / 10s per user/IP) + Forgot Password fixed window (5 req / 15min) |

---

## 2. Tech Stack and Runtime Foundations

| Concern | Implementation | Details / Location |
|---|---|---|
| Runtime | **.NET 10 (`net10.0`)** | C# 13 / Minimal APIs |
| API Style | **ASP.NET Core Minimal APIs** | No MVC controllers; endpoint slices implement `IEndpoint` |
| ORM | **Entity Framework Core 10** | SQL Server + SQLite providers |
| Primary Database | **SQL Server** | `MonsterConnection` in `appsettings.json` (AppDbContext: Users, Tokens, Plans, Sessions, ReviewTasks, RecitationResults, RecitationWordResults, Reports, GeneralReports) |
| Quran Metadata DB | **SQLite** | `quran-metadata.sqlite` in `Persistence/` (QuranDbContext: Surahs, Juzs, Verses, Words, PageMetadata) |
| Quran Imlaei DB | **SQLite** | `imlaei.sqlite` via `ImlaeiConnection` (ImlaeiDbContext: Words table mapped to `ImlaeiWord` for phonetic normalization) |
| Mutashabihat DB | **SQLite** | `mutashabihat.sqlite` in `Persistence/` (MutashabihatDbContext: Phrases, Occurrences, Links, Pages) |
| Identity & Auth | `Microsoft.AspNetCore.Identity` | `IdentityDbContext<AppUser>` |
| JWT Tokens | `Microsoft.AspNetCore.Authentication.JwtBearer` | HS256, 15-min lifetime, query-string auth support for SignalR `/hubs` |
| Refresh Tokens | Custom `RefreshTokens` table | SHA-256 hashed via `TokenHasherService`, 24h background cleanup |
| Real-time Streaming | **ASP.NET Core SignalR** | `RecitationHub` on `/hubs/recitation`, 256KB max message size |
| ASR Integration | **WebSocket Client (`ClientWebSocket`)** | Connects to external Python FastAPI/ASR service (`RecitationAsrOptions`) |
| Word Alignment Engine | **Custom Cumulative Aligner** | `LockedTranscriptAligner`, `LockedSpokenWordAdapter`, `WordComparisonEngine`, `ArabicNormalizer` |
| AI Service Integration | **HttpClient (`IAiService` / `AiService`)** | Connects to external ITI AI API (`AiOptions`, model: `deepseek.v3.2`) |
| CQRS / Mediation | **MediatR 11** | Commands, Queries, Handlers auto-scanned from assembly |
| Validation | **FluentValidation 12** | Scanned from assembly via `AddValidatorsFromAssemblyContaining<Program>()` |
| Background Jobs | **Hangfire 1.8** with SQL Server storage | `WeeklyTasksJob` (00:00 Egypt time) & `ProcessExpiredMemorizationSessionsJob` (00:05 Egypt time) |
| Email Delivery | SMTP via `SmtpEmailService` (Gmail) | Configured in `EmailSettings` |
| Rate Limiting | ASP.NET Core RateLimiter | Global partitioned sliding window (50 req / 10s per user/IP) + `ForgotPasswordPolicy` (5 req / 15 min per IP) |
| Static Files | `UseStaticFiles()` | Serves `wwwroot/uploads/profile-images/` |
| Documentation | `Microsoft.AspNetCore.OpenApi` + Swagger UI | Development only (`/swagger`, `/openapi/v1.json`) |

**Key Configuration Sections (`appsettings.json`):**
- `ConnectionStrings:MonsterConnection` — SQL Server
- `ConnectionStrings:QuranConnection` — SQLite metadata
- `ConnectionStrings:ImlaeiConnection` — SQLite imlaei orthography
- `ConnectionStrings:MutashabihatConnection` — SQLite mutashabihat
- `Jwt` — Issuer, Audience, Lifetime (Signing key loaded from `JwtOptions` / `Jwt__Key` env var)
- `EmailSettings` — SMTP credentials and base URLs
- `AiOptions` — `BaseUrl` (`http://apiaccess.iti.net.eg/api/v1`), `ModelId` (`deepseek.v3.2`), `ApiKey` (read from `SBG_API_KEY` env var)
- `RecitationAsr` — Python ASR WebSocket URL, model, preset, audio encoding (`pcm_f32le`), sample rate (`16000`), timeouts
- `Mutashabihat` — `SourceDirectory` (`Persistence/SeedData`), `SeedOnStartup` (`true`/`false`)

---

## 3. Architecture Style

**Vertical Slice Architecture:** Features are grouped by business capability inside `Features/`. Slices directly interact with DbContexts, external clients, or MediatR commands/queries without an arbitrary service/repository layer.

### Core Architectural Principles:
1. **Self-Contained Slices:** Each slice folder contains its endpoint, request/response DTOs, MediatR command/query, handler, and validator.
2. **Endpoint Discovery:** All HTTP endpoints implement `IEndpoint` (`Common/Contracts/IEndpoint.cs`). `AddEndpoints(assembly)` and `MapEndpoints()` automatically discover and map them during startup.
3. **Orchestrators for Multi-Step Transactions and Cross-Cutting Workflows:**
   - `CreatePlanOrchestrator`: Coordinates Plan, Sessions, and FarReview tasks creation in one transaction.
   - `GetPlanDetailsOrchestrator`: Loads full plan graph, sessions with `IsFirstAttemptWindow`, and review tasks.
   - `EditPlanOrchestrator`: Handles plan update, session/task regeneration, and updated details loading.
   - `DeletePlanOrchestrator`: Coordinates soft-delete cascade across plan, sessions, and tasks.
   - `GenerateWeeklyTasksOrchestrator`: Hangfire batch generation of FarReview tasks.
   - `EndLiveSessionOrchestrator`: Coordinates live session finalization, persistence, task completion, NearReview generation via `CloseCommand` on memorization pass (≥90%), AI coaching reflection generation, and `Report` linkage/updates on re-recite.
   - `EndSessionOrchestrator`: Coordinates free recitation finalization and AI feedback.
   - `ProcessExpiredMemorizationSessionsOrchestrator`: Daily job evaluating overdue Available sessions, absence decrement, and plan auto-closure.
   - Orchestrators are registered in DI as `Scoped`.
4. **Envelope Standardization:**
   - Handlers return `RequestResult<T>` (`Common/Models/RequestResult.cs`).
   - Endpoints serialize HTTP responses as `EndpointResponse<T>` (`Common/Models/EndpointResponse.cs`).
   - Unhandled server exceptions (500) are intercepted by `ExceptionHandlingMiddleware` and returned as standard RFC 7807 `ProblemDetails`.

---

## 4. Project Structure

```
src/Hafizun/Hafizun/
├── Program.cs                                 ← DI registration, middleware pipeline, rate limiting, Hangfire, hubs, seeder
├── appsettings.json                           ← DB connections, JWT, ASR, AI, Email, Mutashabihat settings
├── Hafizun.csproj                             ← .NET 10 project file
├── Common/
│   ├── Constants/                             ← MemorizationSchedulingConstants
│   ├── Constants/Routes/                      ← ApiRoutes partial classes (Plans, Profile, Quran, Recitation, LiveRecitation, Auth...)
│   ├── Contracts/                             ← IEndpoint, IJwtService, IAiService, IEmailService, ICurrentUser, IEgyptDateTimeHelper, etc.
│   ├── Enums/                                 ← ErrorCode (mapped to HTTP statuses)
│   ├── Extensions/                            ← EndpointExtensions, HangfireExtensions
│   ├── Middleware/                            ← ExceptionHandlingMiddleware
│   ├── Models/                                ← EndpointResponse<T>, RequestResult<T>, PagedResponse<T>, AiChatRequest/Response
│   ├── Options/                               ← JwtOptions, EmailSettings, RecitationAsrOptions, MutashabihatOptions, AiOptions
│   ├── Services/                              ← AiService, JwtService, RefreshTokenService, CurrentUser, TokenHasherService, EgyptDateTimeHelper...
│   └── Validation/                            ← PasswordValidationExtensions (StrongPassword validator)
├── Domain/
│   ├── Entities/                              ← AppUser, RefreshToken, Plan, PlanMemorizationSession, PlanReviewTask,
│   │                                              RecitationResult, RecitationWordResult, Report, GeneralReport,
│   │                                              Juz, Surah, QuranVerse, Word, PageMetadata, ImlaeiWord,
│   │                                              MutashabihatPhrase, MutashabihatPhraseOccurrence, AyahMutashabihatPhrase, QuranPage
│   └── Enums/                                 ← Day, PlanStatus, PlanItemStatus, ReviewType, WordStatus
├── Features/
│   ├── Authentication/
│   │   ├── ConfirmEmail/                      ← GET/POST /api/confirm-email
│   │   ├── ForgotPassword/                    ← POST /api/forgot-password (rate limited: 5 req / 15 min)
│   │   ├── Login/                             ← POST /api/login
│   │   ├── Logout/                            ← POST /api/logout
│   │   ├── Refresh/                           ← POST /api/refresh
│   │   ├── Register/                          ← POST /api/register
│   │   ├── ResendConfirmationEmail/           ← POST /api/resend-confirmation-email
│   │   └── ResetPassword/                     ← POST /api/reset-password
│   ├── OAuth/Google/
│   │   ├── GoogleLogin/ & GoogleLoginCallback/← Challenge & callback flow
│   │   ├── GoogleRegister/ & GoogleRegisterCallback/
│   │   └── Exchange/                          ← OAuth token exchange endpoint
│   ├── Profile/
│   │   ├── ChangeProfilePhoto/                ← PUT /api/profile/image (multipart/form-data)
│   │   ├── CompleteOnboarding/                ← PATCH /api/profile/onboarding ("dashboard" | "planWizard")
│   │   ├── EditProfile/                       ← PUT /api/profile/edit (validates unique username & password check)
│   │   ├── SetCurrentPlan/                    ← PUT /api/profile/current-plan (verifies plan ownership)
│   │   └── ViewProfile/                       ← GET /api/profile/details (includes onboarding flags & currentPlanId)
│   ├── Quran/
│   │   ├── GetAyahs/                          ← GET /api/quran/surahs/{surahNumber}/ayahs (returns words)
│   │   ├── GetJuzSurahs/                      ← GET /api/quran/juz/{juzNumber}/surahs
│   │   ├── GetMetadata/                       ← GET /api/quran/metadata (anonymous, Surahs + Juz list)
│   │   ├── GetSurahs/                         ← GET /api/quran/surahs (authorized, Surah summaries)
│   │   └── Mutashabihat/
│   │       ├── GetAyahMutashabihat/           ← GET /api/quran/surahs/{surahNumber}/ayahs/{ayahNumber}/mutashabihat
│   │       ├── GetPageMutashabihat/           ← GET /api/quran/pages/{pageNumber}/mutashabihat
│   │       └── Shared/                        ← IMutashabihatQueryService, MutashabihatQueryService, DTOs
│   ├── LiveRecitation/
│   │   ├── StartLiveSession/                  ← POST /api/live-recitation/session/start (bound to TaskId/TaskType, loads page words & imlaei text)
│   │   └── EndLiveSession/                    ← DELETE /api/live-recitation/session/end/{sessionId}?aborted={bool}&durationSeconds={double?} (EndLiveSessionOrchestrator)
│   ├── Recitation/ (Free Recitation & Hub Infrastructure)
│   │   ├── Asr/                               ← IPythonAsrClient, PythonAsrClient, PythonAsrClientFactory, AsrServerEvent
│   │   ├── EndSession/                        ← DELETE /api/recitation/session/end/{sessionId}?aborted={bool}&durationSeconds={double?} (EndSessionOrchestrator)
│   │   ├── Enums/                             ← WordStatus (Correct, Wrong, Missing, Extra, Pending, Hidden)
│   │   ├── Hubs/                              ← RecitationHub (/hubs/recitation)
│   │   ├── Models/                            ← RecitationSession, SessionWord, SessionState, StreamingConnection
│   │   ├── Services/                          ← RecitationStreamingService, WordComparisonEngine, LockedTranscriptAligner, LockedSpokenWordAdapter, ArabicNormalizer...
│   │   ├── StartSession/                      ← POST /api/recitation/session/start (free recitation)
│   │   └── Stores/                            ← MemoryRecitationSessionStore, MemoryStreamingConnectionStore
│   ├── Common/
│   │   └── SessionReflection/                 ← GenerateWeeklyReflectionCommand/Handler/Response, WeeklyReflectionPromptBuilder (Session, Revision, Tarteel)
│   ├── PlanManagement/
│   │   ├── Plan/
│   │   │   ├── CreatePlan/                    ← POST /api/plans (CreatePlanOrchestrator)
│   │   │   ├── DeletePlan/                    ← DELETE /api/plans/{id} (DeletePlanOrchestrator, soft-delete cascade)
│   │   │   ├── EditPlan/                      ← PUT /api/plans/{id} (EditPlanOrchestrator, updates + regenerates items)
│   │   │   ├── GetAllPlans/                   ← GET /api/plans (summary cards for dashboard)
│   │   │   ├── GetPlanDetails/                ← GET /api/plans/{id} (GetPlanDetailsOrchestrator)
│   │   │   └── GetReflectionReport/           ← GET /api/plans/{planId}/reflection-report (GetReflectionReportHandler, 7-day cached GeneralReport)
│   │   ├── Session/
│   │   │   └── GetTaskResult/                 ← GET /api/plans/tasks/{taskId}/result (GetTaskResultHandler, returns latest result, mistakes & report)
│   │   ├── PlanMemorizationSession/
│   │   │   ├── Create/                        ← CreateMemorizationSessionCommand / Handler (chunking algorithm)
│   │   │   ├── Delete/                        ← DeleteMemorizationSessionsCommand / Handler (soft delete)
│   │   │   ├── Edit/                          ← EditMemorizationSessionsCommand / Handler (soft-delete old, add new)
│   │   │   ├── ExpiryJob/                     ← ProcessExpiredMemorizationSessionsJob & Orchestrator (daily 00:05 Egypt)
│   │   │   └── GetByPlanId/                   ← GetPlanMemorizationSessionsQuery / Handler
│   │   └── PlanReviewTask/
│   │       ├── Close/Create/                  ← CloseCommand / CloseHandler (creates 7 NearReview tasks upon passing memorization)
│   │       ├── Distant/Create/                ← CreateReviewTaskCommand / Handler, WeeklyTasksJob (daily 00:00 Egypt), GenerateWeeklyTasksOrchestrator
│   │       ├── Distant/Delete/                ← DeleteReviewTasksCommand / Handler (soft delete)
│   │       ├── Distant/Edit/                  ← EditReviewTasksCommand / Handler (soft-delete old, add new)
│   │       ├── GetByPlanId/                   ← GET /api/plans/{id}/review-tasks (GetPlanReviewTasksEndpoint, paginated)
│   │       └── GetMistakesByTaskId/           ← GET /api/plans/review-tasks/{taskId}/mistakes (errors grouped by page with CurrentPlanId & IsCurrentPlan)
│   └── CheckHealth/                           ← GET /api/check-health
├── Persistence/
│   ├── AppDbContext.cs                        ← IdentityDbContext<AppUser> (Users, RefreshTokens, Plans, Sessions, ReviewTasks, RecitationResults, RecitationWordResults, Reports, GeneralReports)
│   ├── QuranDbContext.cs                      ← SQLite DbContext (Surahs, Juzs, Verses, Words, PageMetadata)
│   ├── ImlaeiDbContext.cs                     ← SQLite DbContext (Words table -> ImlaeiWord)
│   ├── MutashabihatDbContext.cs               ← SQLite DbContext (Phrases, Occurrences, AyahPhraseLinks, QuranPages)
│   ├── MutashabihatDataSeeder.cs              ← JSON seeder for Mutashabihat SQLite database
│   ├── SeedData/                              ← Seed JSON files for Mutashabihat
│   ├── quran-metadata.sqlite                  ← SQLite database file for Quran text & metadata
│   ├── mutashabihat.sqlite                    ← SQLite database file for Mutashabihat phrases
│   └── Configurations/                        ← EF Core entity configurations
└── Migrations/                                ← AppDbContext migrations & Mutashabihat/ migrations
```

---

## 5. Request Lifecycle Pattern

### A) Standard CQRS Endpoint Flow
```
HTTP Request (e.g. POST /api/login or GET /api/quran/surahs)
  → Endpoint.MapEndpoint()
      → (Optional) Validates Command/Query via FluentValidation IValidator<T>
      → Calls Handler.Handle(...) or mediator.Send(command/query)
          → Executes business logic / queries DB
          → Returns RequestResult<TResponse>
      → Wraps in EndpointResponse<TResponse>.Success(...) or .Failure(...)
      → Returns Results.Ok(...), Results.BadRequest(...), Results.NotFound(...), or Results.Unauthorized()
```

### B) Live Recitation Lifecycle Flow (`Features/LiveRecitation`)

#### 1. Start Live Session (`POST /api/live-recitation/session/start`)
```
StartLiveSessionEndpoint
  → Validates StartLiveSessionCommand (TaskId, TaskType: "NewMemorization" | "NearReview" | "FarReview")
  → StartLiveSessionHandler
      → Verifies user ownership and confirms plan is not Closed
      → For NewMemorization:
          - If IsFirstAttemptWindow == true: enforces strict same-day availability (nowEgypt == expireEgyptDate && nowUtc <= ExpireAt)
          - If IsFirstAttemptWindow == false (retry): enforces AvailableAt <= nowUtc <= ExpireAt
      → For NearReview / FarReview:
          - Confirms status == Available OR (status == Locked and current Egypt date is within [AvailableAt, ExpireAt])
      → Reads Task.Pages list
      → Queries quranContext.PageMetadata to compute exact FirstWordId & LastWordId boundaries
      → Queries quranContext.Words & imlaeiContext.Words for word tokens in range (builds SessionWord list with Uthmani text, ImlaeiText, and NormalizedText)
      → Groups words into exact SurahRanges (SurahNumber, StartAyah, EndAyah)
      → Creates SessionState in IRecitationSessionStore with LiveTaskId, LiveTaskType, and StartedAtUtc
  → Returns 200 OK with StartLiveSessionResponse (SessionId, StartedAt, SurahRanges, Words)
```

#### 2. SignalR Streaming on `/hubs/recitation`
```
Client connects: /hubs/recitation?access_token=<JWT>
Client invokes: StartStreaming(sessionId)
  → RecitationStreamingService connects WebSocket to Python ASR (wss://.../v1/ws/transcribe)
Client streams: SendAudioChunk(samples) or SendAudioChunkBase64(base64Pcm)
  → Audio forwarded as pcm_f32le
Python ASR returns events:
  → VadEvent, PartialTranscript, StableTranscript
  → Word evaluation performed using LockedTranscriptAligner & LockedSpokenWordAdapter
  → Hub broadcasts WordEvaluationResult & StableTranscript to client
```

#### 3. End Live Session (`DELETE /api/live-recitation/session/end/{sessionId}?aborted={bool}&durationSeconds={double?}`)
```
EndLiveSessionEndpoint
  → EndLiveSessionOrchestrator.OrchestrateAsync()
      → mediator.Send(EndLiveSessionCommand) → EndLiveSessionHandler
          → Validates session & LiveTaskId
          → Stops streaming, cleans up connection & memory session
          → If aborted == true: returns empty cancellation summary
          → Computes accuracy, total words, correct words, mistakes, duration
          → Filters mistakes: instantiates RecitationWordResult records ONLY for incorrect words (Wrong, Missing, Extra)
          → Persists RecitationResult in AppDbContext (linked to PlanMemorizationSessionId or PlanReviewTaskId)
          → If AccuracyPercentage >= 90%:
              - Updates task: Status = PlanItemStatus.Completed, CompletedAt = UtcNow, Result = accuracy
              - For MemorizationSession: recovers ConsecutiveAbsenceBalance += 1 (max 0) and unlocks next Locked session
          → If AccuracyPercentage < 90%:
              - Keeps task Available, moves ExpireAt to next selected day (without decrementing absence balance)
          → AppDbContext.SaveChangesAsync()
      → If memorization session passed (Accuracy >= 90%):
          → Orchestrator invokes CloseCommand (PlanReviewTask/Close/Create) → creates 7 NearReview tasks covering the memorized pages
      → Orchestrator invokes GenerateWeeklyReflectionCommand (ReflectionType.Session / ReflectionType.Revision) via IAiService
          → WeeklyReflectionPromptBuilder constructs Arabic prompt with mistakes, surahs, and session stats
          → IAiService (deepseek.v3.2) returns JSON with summary, focus areas, and advice
          → Maps AI feedback into AiCoachCommentDto list (praise/improvement/rule)
          → Persists or Updates Report entity:
              - If user re-recited: updates the existing Report linked to the previous RecitationResult for this task and sets RecitationResultId
              - If first time: persists a new Report entity linked to RecitationResult
  → Returns 200 OK with EndLiveSessionResponse (Accuracy, SurahRanges, Mistake attention list, AI Coach Comments, ReportId, RecitationResultId)
```

### C) Task Results & Reflection Reports Lifecycle Flows

#### 1. Get Task Result (`GET /api/plans/tasks/{taskId}/result?taskType={string}`)
```
GetTaskResultEndpoint.MapEndpoint()
  → GetTaskResultQuery (TaskId, TaskType, UserId)
  → GetTaskResultHandler
      → Identifies task (auto-detects Memorization vs Review if not specified) and verifies user ownership
      → Directly queries AppDbContext.RecitationResults for the latest result for this TaskId
      → Directly queries AppDbContext.Reports for the linked Report (where r.RecitationResultId == result.Id or r.Id == result.ReportId, excluding GeneralReport)
      → Enriches word mistakes with Arabic surah names from QuranDbContext
  → Returns 200 OK with GetTaskResultResponse (TaskId, TaskType, PlanId, PlanTitle, Pages, TaskStatus, RecitationResult, WordResults, Report)
```

#### 2. Get Reflection Report (`GET /api/plans/{planId}/reflection-report`)
```
GetReflectionReportEndpoint.MapEndpoint()
  → GetReflectionReportQuery (PlanId, UserId)
  → GetReflectionReportHandler
      → Verifies plan ownership
      → Fetches last 2 session-level Report entities (CurrentReport & PreviousReport, excluding GeneralReport)
      → Fetches last 7 memorization session accuracies and last 7 review task accuracies
      → Resolves WeeklyReport:
          - If a non-expired GeneralReport exists (ExpireAt > UtcNow), returns cached report
          - Otherwise, aggregates last 7 days of recitation results, formats prompts via WeeklyReportPromptBuilder, calls IAiService, persists new GeneralReport (expires in 7 days), and returns DTO
  → Returns 200 OK with ReflectionReportResponse (CurrentReport, PreviousReport, SessionAccuracies, RevisionAccuracies, WeeklyReport)
```

---

## 6. Persistence and Data Sources

### 1. `AppDbContext` (SQL Server — `MonsterConnection`)
Extends `IdentityDbContext<AppUser>`. Owns user accounts, authentication tokens, plan entities, recitation results, and AI reports.

| Entity | Primary Key | Key Fields / Features |
|---|---|---|
| `AppUser` | `string` (Id) | `FullName`, `ProfileImg`, `HasCompletedDashboardOnboarding`, `DashboardOnboardingCompletedAt`, `HasCompletedPlanWizardTour`, `PlanWizardTourCompletedAt`, `CurrentPlanId`, `IsDeleted`, `DeletedAt` |
| `RefreshToken` | `int` (Id) | `TokenHash` (SHA-256), `UserId`, `ExpiryDate`, `IsRevoked`, `IsUsed` |
| `Plan` | `Guid` (Id) | `UserId`, `PlanName`, `PagesCountPerSession`, `Status`, `ConsecutiveAbsenceBalance` (int, default 0, range [-3,0]), `MemorizationSessionDays` (JSON), `MemorizationSurahIds` (JSON), `MemorizationJuzNumbers` (JSON), `MemorizationPageNumbers` (JSON), `ReviewSurahIds` (JSON), `ReviewJuzNumbers` (JSON), `ReviewPageNumbers` (JSON), `NextGenerationDate`, `IsDeleted`, `DeletedAt` |
| `PlanMemorizationSession` | `Guid` (Id) | `PlanId`, `OrderIndex`, `Pages` (JSON `List<int>`), `Status` (`Locked`/`Available`/`Completed`), `AvailableAt` (UTC), `ExpireAt` (UTC), `IsFirstAttemptWindow` (`bool`), `CompletedAt`, `IsDeleted`, `DeletedAt` |
| `PlanReviewTask` | `Guid` (Id) | `PlanId`, `OrderIndex`, `ReviewType` (`FarReview`/`NearReview`), `Pages` (JSON `List<int>`), `Status`, `AvailableAt`, `ExpireAt`, `CompletedAt`, `Result`, `IsDeleted`, `DeletedAt` |
| `RecitationResult` | `Guid` (Id) | `UserId`, `PlanMemorizationSessionId` (nullable FK), `PlanReviewTaskId` (nullable FK), `ReportId` (nullable FK to Report), `AccuracyPercentage`, `TotalWords`, `CorrectWords`, `MistakeCount`, `DurationTicks`, `StartedAt`, `CompletedAt` |
| `RecitationWordResult` | `Guid` (Id) | `RecitationResultId` (FK), `GlobalIndex`, `PageNumber`, `SurahNumber`, `AyahNumber`, `WordNumber`, `ExpectedWord`, `SpokenWord`, `Status` (Only persisted for mistakes: Wrong, Missing, Extra) |
| `Report` | `Guid` (Id) | `PlanId` (FK), `RecitationResultId` (nullable FK to RecitationResult), `Summary`, `BestPracticeTimeRecommendation`, `FocusAreas`, `NextSessionAdvice`, `CreatedAt` |
| `GeneralReport` (inherits `Report`) | `Guid` (Id) | Inherits all Report fields (TPH discriminator) + `ExpireAt` (DateTime UTC), `Strengths` (string). Cached for 7 days. |

**JSON-Backed Value Converters:**
All `List<int>` and `List<Day>` columns in `Plan`, `PlanMemorizationSession`, and `PlanReviewTask` use custom EF Value Converters (`JsonSerializer`) and `ValueComparer<List<T>>` configured in `Persistence/Configurations/`.

### 2. `QuranDbContext` (SQLite — `quran-metadata.sqlite`)
Read-only metadata database bundled in `Persistence/`.

| DbSet | Entity | Table | Purpose |
|---|---|---|---|
| `Surahs` | `Surah` | `surahs` | 114 Surahs (Name, NameArabic, StartPage, EndPage, TotalAyahs, RevelationType) |
| `Juzs` | `Juz` | `juzs` | 30 Juz (JuzNumber, StartSurah, StartAyah, EndSurah, EndAyah, StartPage, EndPage) |
| `Verses` | `QuranVerse` | `verses` | Complete Quran verses with SurahNumber, AyahNumber, PageNumber, and Arabic text |
| `Words` | `Word` | `words` | Word-by-word Quran text with SurahNumber, AyahNumber, WordNumber, text, simple text, and Uthmani script |
| `PageMetadata` | `PageMetadata` | `page_metadata` | Quran page metadata (PageNumber, SurahNumber, FirstWordId, LastWordId, LineCount, AyahCount) |

> **Note:** `QuranDbContext` is read-only and has **no EF migrations**. Never execute `Add-Migration` for `QuranDbContext`.

### 3. `ImlaeiDbContext` (SQLite — `imlaei.sqlite`)
Read-only standard Imlaei orthography database mapped via `ImlaeiConnection`.

| DbSet | Entity | Table | Purpose |
|---|---|---|---|
| `Words` | `ImlaeiWord` | `words` | Normalized standard Arabic text per word (`id`, `location`, `surah`, `ayah`, `word`, `text`) used by `StartLiveSessionHandler` and `StartSessionHandler` for accurate phonetic comparison against ASR outputs. |

### 4. `MutashabihatDbContext` (SQLite — `mutashabihat.sqlite`)
Dedicated SQLite database for repeated Quranic phrases (Mutashabihat).

| DbSet | Entity | Purpose |
|---|---|---|
| `Phrases` | `MutashabihatPhrase` | Normalized mutashabihat phrase text and summary metadata |
| `Occurrences` | `MutashabihatPhraseOccurrence` | Specific occurrences of phrases across Surah, Ayah, Page, and word positions |
| `AyahPhraseLinks` | `AyahMutashabihatPhrase` | Cross-reference link between Ayahs and Phrase IDs |
| `QuranPages` | `QuranPage` | Quran page metadata and bounds |

> **Seeding:** `MutashabihatDataSeeder` seeds `mutashabihat.sqlite` from JSON seed files in `Persistence/SeedData/` if `Mutashabihat:SeedOnStartup` is enabled in `appsettings.json`. Migrations for this context reside in `Migrations/Mutashabihat/`.

---

## 7. Authentication, Authorization, and Rate Limiting

### Identity Configuration
- Password requirements: Min 8 chars, uppercase, lowercase, digit, non-alphanumeric.
- Email confirmation required: `RequireConfirmedEmail = true`.
- Account lockout: 5 failed attempts locks the account for 5 minutes.
- Email token lifetime: Configured to 24 hours via `DataProtectionTokenProviderOptions`.

### JWT & Tokens
- Access token: HS256 signed, **15-minute** expiration.
- Claims: `NameIdentifier` (UserId), `Name` (UserName), `Email`, `"FullName"`.
- SignalR WebSocket Auth: Intercepted in `JwtBearerEvents.OnMessageReceived` when query parameter `access_token` is present on paths starting with `/hubs`.
- Refresh tokens: Stored as SHA-256 hashes (`TokenHasherService`). Purged by `RefreshTokenCleanupService` every 24 hours.

### Rate Limiting
1. **Global Partitioned Rate Limiter (`UseRateLimiter`):**
   - Sliding window limiter: **50 requests per 10 seconds** per partition.
   - Partition key: `user:{userId}` for authenticated users, `ip:{ipAddress}` for anonymous users.
   - On rejection: returns HTTP 429 Too Many Requests with header `Retry-After: 10` and body:
     ```json
     {
       "data": null,
       "message": "لقد تجاوزت الحد المسموح به من الطلبات. يرجى المحاولة لاحقًا.",
       "errorCode": 429,
       "isSuccess": false
     }
     ```
2. **Endpoint-Specific Policy (`ForgotPasswordPolicy`):**
   - Fixed window limiter: **5 requests per 15 minutes** per IP.
   - On rejection: returns HTTP 429 with generic message `"تحقق من بريدك، أرسلنا رابط الاستعادة"` to prevent email enumeration.

---

## 8. Plan Domain Overview

### Domain Relationships

```
Plan (1) ───< (Many) PlanMemorizationSession
Plan (1) ───< (Many) PlanReviewTask
Plan (1) ───< (Many) Report (including GeneralReport)
AppUser (1) ───< (Many) Plan
AppUser (1) ───< (Many) RecitationResult
PlanMemorizationSession (1) ───< (Many) RecitationResult
PlanReviewTask (1) ───< (Many) RecitationResult
RecitationResult (1) ─── (0..1) Report
RecitationResult (1) ───< (Many) RecitationWordResult
```

### Review Types & Rules
- `ReviewType.FarReview`: Distant revision tasks created automatically upon plan creation, plan edit, and regenerated weekly via Hangfire.
  - Exactly 7 FarReview tasks are created per cycle.
  - Review pages are divided evenly among the 7 tasks.
  - `AvailableAt` progresses from `CreatedAt + i days` (day 0 through 6).
  - `ExpireAt` is set to `CreatedAt + 7 days`.
- `ReviewType.NearReview`: Close revision tasks generated automatically when a user passes a memorization session (`AccuracyPercentage >= 90%`) via `CloseCommand` in `EndLiveSessionOrchestrator`.
  - Creates 7 tasks spanning all pages memorized in that session.
  - `AvailableAt` is set to `CreatedAt.AddDays(i + 1)`.
  - `ExpireAt` expires exactly 1 day after `AvailableAt`.

### Soft Deletion
All plan entities (`Plan`, `PlanMemorizationSession`, `PlanReviewTask`) implement `IsDeleted` (`bool`) and `DeletedAt` (`DateTime?`, UTC). Deleting a plan cascades soft-deletion to all its sessions and review tasks.

---

## 9. Key Feature Workflows & Endpoints

### 1. Live Recitation Endpoints (`Features/LiveRecitation`)

| Endpoint | Method | Auth | Details |
|---|---|---|---|
| `/api/live-recitation/session/start` | POST | JWT | Starts live recitation session bound to `taskId` & `taskType`. Validates `IsFirstAttemptWindow` availability, loads Uthmani & Imlaei words, returns `sessionId`, `surahRanges`, and `words`. |
| `/api/live-recitation/session/end/{sessionId}` | DELETE | JWT | Ends live recitation session (`?aborted=bool&durationSeconds=double?`). Saves `RecitationResult`, persists mistake `RecitationWordResult` items, marks task completed on pass (≥90%), triggers NearReview tasks creation, updates/links `Report`, and returns AI coaching comments. |

### 2. Free Recitation Endpoints & Real-Time Hub (`Features/Recitation`)

| Endpoint / Hub | Protocol | Auth | Details |
|---|---|---|---|
| `/api/recitation/session/start` | POST | JWT | Ad-hoc free recitation session start for given Surah and Ayah range |
| `/api/recitation/session/end/{sessionId}` | DELETE | JWT | Ends free recitation session (`?aborted=bool&durationSeconds=double?`) without persisting plan task completion |
| `/hubs/recitation` | SignalR | JWT (`?access_token=`) | Real-time WebSocket audio streaming and live evaluation events via `LockedTranscriptAligner` |

### 3. Plan Management Endpoints

| Endpoint | Method | Auth | Purpose |
|---|---|---|---|
| `/api/plans` | POST | JWT | Creates a new custom plan with sessions & 7 FarReview tasks |
| `/api/plans` | GET | JWT | Returns list of lightweight plan summaries (`GetAllPlansResponse`) |
| `/api/plans/{id}` | GET | JWT | Returns detailed plan graph including sessions and review tasks |
| `/api/plans/{id}` | PUT | JWT | Edits plan metadata and regenerates active sessions & review tasks |
| `/api/plans/{id}` | DELETE | JWT | Cascade soft-deletes plan, sessions, and review tasks |
| `/api/plans/{id}/review-tasks` | GET | JWT | Paginated list of review tasks (`pageNumber`, `pageSize`) |
| `/api/plans/review-tasks/{taskId}/mistakes` | GET | JWT | Per-page grouped historical mistake details across user history, with `CurrentPlanId` & `IsCurrentPlan` |
| `/api/plans/tasks/{taskId}/result` | GET | JWT | Fetches latest recitation result, mistake coordinates, and AI coaching report for a task (`?taskType=`) |
| `/api/plans/{planId}/reflection-report` | GET | JWT | Returns current/previous session reports, accuracy trends, and 7-day cached AI weekly `GeneralReport` |

### 4. Profile Endpoints

| Endpoint | Method | Auth | Details |
|---|---|---|---|
| `/api/profile/details` | GET | JWT | Returns user profile, `hasCompletedDashboardOnboarding`, `hasCompletedPlanWizardTour`, and `currentPlanId` |
| `/api/profile/edit` | PUT | JWT | Updates profile info with unique username verification and password check |
| `/api/profile/image` | PUT | JWT | Uploads profile image (`multipart/form-data`) to `wwwroot/uploads/profile-images/` |
| `/api/profile/onboarding` | PATCH | JWT | Marks `"dashboard"` or `"planWizard"` tour completed |
| `/api/profile/current-plan` | PUT | JWT | Sets active `currentPlanId` after verifying ownership |

### 5. Quran & Mutashabihat Endpoints

| Endpoint | Method | Auth | Details |
|---|---|---|---|
| `/api/quran/metadata` | GET | Anonymous | Returns full list of Juzs and Surahs metadata |
| `/api/quran/surahs` | GET | JWT | Returns list of all Surahs |
| `/api/quran/surahs/{surahNumber}/ayahs` | GET | JWT | Returns Ayahs in range with individual word tokens |
| `/api/quran/juz/{juzNumber}/surahs` | GET | JWT | Returns Surahs in specified Juz with ayah bounds |
| `/api/quran/surahs/{surahNumber}/ayahs/{ayahNumber}/mutashabihat` | GET | Anonymous | Returns repeated phrase occurrences for an Ayah |
| `/api/quran/pages/{pageNumber}/mutashabihat` | GET | Anonymous | Returns repeated phrases for all Ayahs on a Quran page |

---

## 10. Business Rules and Domain Rules

All rules below are **enforced in code**:

| Rule | Enforcement Location | Status |
|---|---|---|
| Live recitation task must exist, belong to user, and be in an eligible start window | `StartLiveSessionHandler` | Enforced |
| Initial memorization attempt (`IsFirstAttemptWindow == true`) can ONLY start on the `ExpireAt` Egypt date | `StartLiveSessionHandler` | Enforced |
| Retry memorization attempt can start anytime within `[AvailableAt, ExpireAt]` | `StartLiveSessionHandler` | Enforced |
| Locked review tasks whose date window `[AvailableAt, ExpireAt]` covers today's Egypt date can start | `StartLiveSessionHandler` | Enforced |
| Live recitation session end marks task `Completed` only if accuracy ≥ 90% | `EndLiveSessionHandler` | Enforced |
| Memorization session pass (accuracy ≥ 90%) triggers creation of 7 `NearReview` tasks | `EndLiveSessionOrchestrator`, `CloseHandler` | Enforced |
| Re-recitation updates existing `Report` entity linked to the session/task instead of creating duplicates | `EndLiveSessionOrchestrator` | Enforced |
| Persist only incorrect words to `RecitationWordResult` table (optimizes DB storage) | `EndLiveSessionHandler` | Enforced |
| PlanName required, max 200 chars; PagesCountPerSession > 0; at least 1 day and 1 content source | `CreatePlanValidator`, `EditPlanValidator` | Enforced |
| Resolved Quran pages are deduplicated and sorted ascending | `ResolvePages()` in handlers | Enforced |
| Remainder pages go to earliest memorization sessions | `CreateMemorizationSessionHandler`, `EditMemorizationSessionsHandler` | Enforced |
| Exactly 7 FarReview tasks generated per weekly cycle | `CreateReviewTaskHandler`, `EditReviewTasksHandler` | Enforced |
| Plan soft delete cascades to sessions and review tasks | `DeletePlanOrchestrator` | Enforced |
| Setting current plan verifies user ownership | `SetCurrentPlanHandler` | Enforced |
| Username update checks uniqueness against active users | `EditProfileHandler` | Enforced |
| Email confirmation required before login | Identity options (`RequireConfirmedEmail = true`) | Enforced |
| Global rate limiting (50 req / 10s per user/IP) & Forgot password rate limiting (5 req / 15 min) | ASP.NET Core RateLimiter in `Program.cs` | Enforced |
| SignalR audio chunks must be valid `pcm_f32le` within size limits (256KB max) | `RecitationHub`, `RecitationAsrOptions` | Enforced |
| AI API Key must be set in `SBG_API_KEY` environment variable | `AiService` | Enforced |
| Weekly review task regeneration runs in batches of 100 plans | `GenerateWeeklyTasksOrchestrator` | Enforced |
| Weekly `GeneralReport` expires after 7 days; returned cached if valid, regenerated otherwise | `GetReflectionReportHandler` | Enforced |

---

## 11. API Contracts Frontend Depends On

### A) Live Recitation Contracts

#### POST `/api/live-recitation/session/start` (Request Body)
```typescript
interface StartLiveSessionCommand {
  taskId: string;       // Guid of PlanMemorizationSession or PlanReviewTask
  taskType: "NewMemorization" | "NearReview" | "FarReview";
}
```

#### POST `/api/live-recitation/session/start` (Response Data)
```typescript
interface StartLiveSessionResponse {
  sessionId: string;
  startedAt: string;
  surahRanges: {
    surahNumber: number;
    startAyah: number;
    endAyah: number;
  }[];
  words: {
    globalIndex: number;
    pageNumber: number;
    surahNumber: number;
    ayahNumber: number;
    wordNumber: number;
    text: string;
    normalizedText: string;
  }[];
}
```

#### DELETE `/api/live-recitation/session/end/{sessionId}?aborted={bool}&durationSeconds={double?}` (Response Data)
```typescript
interface EndLiveSessionResponse {
  sessionId: string;
  surahId: number;
  surahName: string;
  startAyah: number;
  endAyah: number;
  lastReadAyah: number | null;
  isMultiSurah: boolean;
  surahRanges: {
    surahNumber: number;
    surahName: string;
    startAyah: number;
    endAyah: number;
  }[];
  accuracyPercentage: number;
  durationSeconds: number;
  totalWords: number;
  correctWords: number;
  mistakeCount: number;
  isMemorizationSession: boolean;
  planId: string | null;
  recitationResultId: string | null;
  reportId: string | null;
  pages: number[];
  aiCoachComments: {
    id: string;
    kind: "praise" | "improvement" | "rule";
    title: string;
    text: string;
  }[];
  wordsNeedingAttention: {
    wordIndex: number;
    pageNumber: number;
    surahId: number;
    ayahNumber: number;
    expectedWord: string;
    spokenWord: string | null;
    reason: string;
  }[];
}
```

### B) SignalR Events (`/hubs/recitation`)
- `VadEvent` → `{ isSpeech: boolean, prob: number }`
- `ProvisionalEvaluationResult` → `WordEvaluationItem[]`
- `PartialTranscript` → `{ text: string, words: any[] }`
- `StableTranscript` → `{ text: string, words: any[] }`
- `WordEvaluationResult` → `WordEvaluationItem[]` (`wordIndex`, `status`, `spokenWord`, `expectedWord`)
- `FinalTranscript` → `{ text: string }`
- `UtteranceComplete` → `{ text: string }`
- `AsrError` → `string`
- `AsrSessionEnd` → `void`

### C) Plan Management Contracts

#### POST `/api/plans` & PUT `/api/plans/{id}` (Request Body)
```typescript
interface CreatePlanRequest {
  planName: string;
  memorizationSessionDays: number[];    // Day enum ints: Sat=0, Sun=1, Mon=2, Tue=3, Wed=4, Thu=5, Fri=6
  pagesCountPerSession: number;
  memorizationSurahIds: number[];
  memorizationJuzNumbers: number[];
  memorizationPageRanges: { fromPage: number; toPage: number }[];
  reviewSurahIds: number[];
  reviewJuzNumbers: number[];
  reviewPageRanges: { fromPage: number; toPage: number }[];
}
```

#### GET `/api/plans/tasks/{taskId}/result?taskType={string}` (Response Data)
```typescript
interface GetTaskResultResponse {
  taskId: string;
  taskType: string;                     // "NewMemorization" | "NearReview" | "FarReview"
  planId: string;
  planTitle: string;
  pages: number[];
  taskStatus: number;                   // PlanItemStatus: 0=Locked, 1=Available, 2=Completed
  taskCompletedAt: string | null;
  recitationResult: {
    id: string;
    reportId: string | null;
    accuracyPercentage: number;
    totalWords: number;
    correctWords: number;
    mistakeCount: number;
    durationTicks: number;
    durationSeconds: number;
    startedAt: string;
    completedAt: string;
    report: TaskReportDto | null;
  } | null;
  wordResults: {
    id: string;
    globalIndex: number;
    pageNumber: number;
    surahNumber: number;
    surahName: string;
    ayahNumber: number;
    wordNumber: number;
    expectedWord: string;
    spokenWord: string | null;
    status: number;                     // WordStatus
    reason: string;                     // e.g. "خطأ في النطق", "كلمة محذوفة لم تُقرأ"
  }[];
  report: TaskReportDto | null;
}

interface TaskReportDto {
  id: string;
  planId: string;
  recitationResultId: string | null;
  summary: string;
  bestPracticeTimeRecommendation: string | null;
  focusAreas: string | null;
  nextSessionAdvice: string | null;
  createdAt: string;
}
```

#### GET `/api/plans/{planId}/reflection-report` (Response Data)
```typescript
interface ReflectionReportResponse {
  currentReport: {
    id: string;
    summary: string;
    bestPracticeTimeRecommendation: string | null;
    focusAreas: string | null;
    nextSessionAdvice: string | null;
    createdAt: string;
  } | null;
  previousReport: {
    id: string;
    summary: string;
    bestPracticeTimeRecommendation: string | null;
    focusAreas: string | null;
    nextSessionAdvice: string | null;
    createdAt: string;
  } | null;
  sessionAccuracies: {
    date: string;
    accuracy: number;
  }[];
  revisionAccuracies: {
    date: string;
    accuracy: number;
  }[];
  weeklyReport: {
    id: string;
    summary: string;
    bestPracticeTimeRecommendation: string | null;
    strengths: string | null;
    focusAreas: string | null;
    nextWeekAdvice: string | null;
    createdAt: string;
    expireAt: string;
  } | null;
}
```

#### GET `/api/plans/review-tasks/{taskId}/mistakes` (Response Data)
```typescript
interface GetReviewTaskMistakesResponse {
  currentPlanId: string;
  totalMistakes: number;
  pages: {
    pageNumber: number;
    hasErrors: boolean;
    emptyMessage: string;
    ayahs: {
      surahNumber: number;
      surahNameArabic: string;
      ayahNumber: number;
      words: {
        globalIndex: number;
        wordNumber: number;
        expectedWord: string;
        occurrences: {
          recitationResultId: string;
          sourceType: string;                 // "Memorization" | "Review" | "Unknown"
          sourceTypeArabic: string;           // "حفظ" | "مراجعة" | "غير محدد"
          sourceSessionId: string | null;
          sourceReviewTaskId: string | null;
          planId: string | null;
          isCurrentPlan: boolean;
          occurredAt: string;
          spokenWord: string | null;
          status: number;                     // WordStatus: 2=Wrong, 3=Missing, 4=Extra
        }[];
      }[];
    }[];
  }[];
}
```

---

## 11b. Memorization Session Scheduling — Feature Summary

### Entity Changes
- **`Plan.ConsecutiveAbsenceBalance`** (`int`, default 0, range `[-3, 0]`): decremented on each missed deadline, incremented toward 0 on success, triggers `PlanStatus.Closed` at -3.
- **`PlanMemorizationSession.AvailableAt`** (`DateTime?` UTC): set when a session becomes Available.
- **`PlanMemorizationSession.ExpireAt`** (`DateTime?` UTC): end-of-day Egypt time (23:59:59.999 local → UTC) for the next selected memorization weekday strictly after the reference date.
- **`PlanMemorizationSession.IsFirstAttemptWindow`** (`bool`, default true): indicates if the session is in its initial attempt window (strictly open on the scheduled Egypt date) vs retry window.
- **`PlanStatus.Closed`**: auto-closed after 3 consecutive missed deadlines.

### Scheduling Rules
- **First session initialization** (CreatePlan, EditPlan): first session → `Available`, `AvailableAt = UtcNow`, `ExpireAt = next selected memorization day strictly after today's Egypt date`, `IsFirstAttemptWindow = true`. All other sessions → `Locked`.
- **Strictly-after rule**: reference date itself is NEVER chosen even if it matches a selected day.
- **Expiry clock**: 23:59:59.999 Egypt local time → UTC (stored in `ExpireAt`).
- **Success (AccuracyPercentage ≥ 90)**: mark current session Completed; recover `ConsecutiveAbsenceBalance += 1` (max 0); unlock exactly one next Locked session with new `ExpireAt` and `IsFirstAttemptWindow = true`; trigger 7 `NearReview` tasks via `CloseCommand`.
- **Failed attempt (AccuracyPercentage < 90)**: keep current session Available; move its `ExpireAt` to next selected day; set `IsFirstAttemptWindow = false`; do NOT change absence balance; do NOT unlock next session.
- **CRITICAL**: A missed/expired session NEVER unlocks the next session. The same session remains Available and receives the next eligible deadline.

### Hangfire Jobs
| Job | ID | Schedule | Responsibility |
|---|---|---|---|
| `WeeklyTasksJob` | "Generate Weekly Tasks" | Daily 00:00 Egypt | Generates FarReview tasks |
| `ProcessExpiredMemorizationSessionsJob` | "Process Expired Memorization Sessions" | Daily 00:05 Egypt | Detects overdue Available sessions, decrements absence balance, reschedules or closes plan |

---

## 12. Current Mismatches / Risks / Technical Debt

### ✅ RESOLVED ITEMS
- **NearReview Tasks Auto-Generation:** `CloseCommand` is now wired directly into `EndLiveSessionOrchestrator`. Passing a memorization session (Accuracy ≥ 90%) generates 7 `NearReview` tasks covering the memorized pages.
- **Task Result Separation:** `GET /api/plans/tasks/{taskId}/result` allows on-demand fetching of recitation results and linked reports without bloating session and review-task list payloads.
- **Report & RecitationResult 1-to-1 Linkage & Re-recite Updates:** `Report` and `RecitationResult` have bi-directional foreign keys. Re-reciting a session updates the existing `Report` with the latest AI reflection and links it to the new `RecitationResult`.
- **Weekly & General AI Reports:** `GET /api/plans/{planId}/reflection-report` returns session trends and caches 7-day AI generated `GeneralReport` records in SQL Server.
- **Global & Route Rate Limiting:** Enforced via ASP.NET Core RateLimiter (sliding window 50 req / 10s per user/IP, fixed window 5 req / 15 min for forgot-password).
- **Imlaei Orthography Integration:** `ImlaeiDbContext` loads standard Arabic text tokens to ensure accurate word matching and letter alignment against ASR models.
- **Review Task Mistakes Cross-Session Query:** `GetReviewTaskMistakesHandler` correctly queries all historical user mistakes for the task's pages, including `CurrentPlanId` and `IsCurrentPlan`.

### ⚠️ Active Technical Debt and Architectural Caveats

1. **Manual Plan Reactivation:**
   - Reopening a `PlanStatus.Closed` plan is not implemented; currently once a plan reaches -3 consecutive missed deadlines, it cannot be reopened via API without database intervention.
2. **AI Service API Key Dependency:**
   - `AiService` requires the `SBG_API_KEY` environment variable. If missing or invalid, AI reflection and report calls log a warning and fall back gracefully without failing endpoint execution.
3. **External Python ASR Dependency:**
   - Recitation real-time audio evaluation requires an active WebSocket server running the Python ASR service at `RecitationAsr:BaseUrl`.
4. **CORS Policy Hardcoded for Local Development:**
   - `FrontendPolicy` allows `http://localhost:4200` with credentials. Must be updated to support environment-specific domain origins before production deployment.
5. **Plaintext Connection Strings in Development:**
   - Database credentials in `appsettings.json` should be migrated to environment variables or secret managers for production.
6. **Hangfire Dashboard Open in Development:**
   - `/hangfire` is enabled without authentication filters in `app.Environment.IsDevelopment()`.

---

## 13. How to Safely Add or Modify Backend Features

### Adding a New Feature Slice
1. Identify domain under `Features/<Domain>/<FeatureName>/`.
2. Create standard slice files:
   - `<Name>Command.cs` or `<Name>Query.cs` (implements `IRequest<TResult>`)
   - `<Name>Handler.cs` (implements `IRequestHandler<TCommand, TResult>`)
   - `<Name>Validator.cs` (extends `AbstractValidator<TCommand>`, auto-scanned)
   - `<Name>Endpoint.cs` (implements `IEndpoint`, auto-registered)
   - `<Name>Request.cs` and `<Name>Response.cs` (DTO contracts)
3. Add route constant to `Common/Constants/Routes/ApiRoutes.<Domain>.cs` (partial class).
4. If the feature involves multi-step transactional persistence or AI orchestration, create a dedicated `Orchestrator` class and register it as `Scoped` in `Program.cs`.

### Persistence & Migrations Rules
- When modifying `AppDbContext` entities, run:
  ```powershell
  dotnet ef migrations add <MigrationName> --project src/Hafizun/Hafizun/Hafizun.csproj --context AppDbContext
  ```
- When modifying `MutashabihatDbContext` entities, run:
  ```powershell
  dotnet ef migrations add <MigrationName> --project src/Hafizun/Hafizun/Hafizun.csproj --context MutashabihatDbContext --output-dir Migrations/Mutashabihat
  ```
- **NEVER** run migrations against `QuranDbContext` or `ImlaeiDbContext` — they map to static read-only SQLite files.

---

## 14. Known Status Map

| Feature / Capability | Status | Implementation Details |
|---|---|---|
| User registration (email/password) | 🟢 Implemented | Requires email confirmation |
| User login (JWT + Refresh token) | 🟢 Implemented | 15-min JWT, SHA-256 hashed refresh token |
| Google OAuth (Login & Register) | 🟢 Implemented | Challenge, callback, and exchange endpoints |
| Forgot & Reset Password | 🟢 Implemented | Rate-limited (5/15min), memory OTP service |
| Email confirmation & Resend | 🟢 Implemented | Token-based, 24h validity |
| User Profile Management | 🟢 Implemented | Details, edit info with username check, avatar upload |
| Onboarding Tour Flags | 🟢 Implemented | "dashboard" and "planWizard" tours via PATCH `/api/profile/onboarding` |
| Set Current Active Plan | 🟢 Implemented | PUT `/api/profile/current-plan` with ownership verification |
| Quran Metadata & Ayahs API | 🟢 Implemented | GET `/api/quran/metadata`, `/api/quran/surahs`, Ayahs with words, Juz-to-Surahs |
| Quran Mutashabihat Queries | 🟢 Implemented | Ayah-level and Page-level repeated phrase lookup |
| Create Custom Plan | 🟢 Implemented | POST `/api/plans` (orchestrated, transactional) |
| List User Plans | 🟢 Implemented | GET `/api/plans` (lightweight summary cards) |
| View Plan Details | 🟢 Implemented | GET `/api/plans/{id}` (full graph with sessions & tasks) |
| Edit Custom Plan | 🟢 Implemented | PUT `/api/plans/{id}` (orchestrated metadata & session/task regeneration) |
| Soft Delete Plan | 🟢 Implemented | DELETE `/api/plans/{id}` (transactional cascade soft delete) |
| Paginated Review Tasks | 🟢 Implemented | GET `/api/plans/{id}/review-tasks` (PagedResponse) |
| Review Task Mistakes by Page | 🟢 Implemented | GET `/api/plans/review-tasks/{taskId}/mistakes` (historical errors grouped by page/ayah with `CurrentPlanId` & `IsCurrentPlan`) |
| Distant Review Tasks (FarReview) | 🟢 Implemented | 7 tasks created per weekly cycle |
| Close Review Tasks (NearReview) | 🟢 Implemented | 7 tasks auto-created upon passing a memorization session via `CloseCommand` |
| Task Result & Analytics API | 🟢 Implemented | GET `/api/plans/tasks/{taskId}/result` (returns latest result, mistake coordinates & report) |
| Reflection & Weekly Report API | 🟢 Implemented | GET `/api/plans/{planId}/reflection-report` (session trends & 7-day cached `GeneralReport`) |
| Free Recitation | 🟢 Implemented | POST `/api/recitation/session/start` & DELETE `/session/end/{sessionId}` |
| Live Plan Recitation | 🟢 Implemented | POST `/api/live-recitation/session/start` & DELETE `/session/end/{sessionId}` (task-bound, persists results, marks task completed, updates reports) |
| Recitation Real-Time Streaming | 🟢 Implemented | SignalR hub `/hubs/recitation` connected to Python ASR service via `LockedTranscriptAligner` |
| AI Service Integration | 🟢 Implemented | `IAiService` calling `http://apiaccess.iti.net.eg/api/v1/student/chat` (`deepseek.v3.2`) |
| AI Coaching & Session Reflections | 🟢 Implemented | `GenerateWeeklyReflectionHandler` and `EndLiveSessionOrchestrator` |
| Hangfire Scheduled Jobs | 🟢 Implemented | `WeeklyTasksJob` (00:00 Egypt) & `ProcessExpiredMemorizationSessionsJob` (00:05 Egypt) |
| Refresh Token Cleanup Service | 🟢 Implemented | Runs every 24h as `IHostedService` |
| Global & Route Rate Limiting | 🟢 Implemented | 50 req / 10s sliding window + 5 req / 15min forgot password |

---

## 15. Quick Reference Cheat Sheet

### Key Entry Points
```
src/Hafizun/Hafizun/
├── Program.cs                                  → DI, middleware order, SignalR hub mapping, Hangfire, rate limiters
├── Common/Constants/Routes/ApiRoutes.cs        → All route definitions (partial classes)
├── Persistence/AppDbContext.cs                 → Primary EF Core DbContext (SQL Server)
├── Persistence/QuranDbContext.cs               → Read-only Quran SQLite DbContext
├── Persistence/ImlaeiDbContext.cs              → Read-only Imlaei orthography SQLite DbContext
├── Persistence/MutashabihatDbContext.cs        → Mutashabihat SQLite DbContext
├── Features/LiveRecitation/                    → Task-bound Live Recitation endpoints & orchestrator
├── Features/Recitation/Hubs/RecitationHub.cs   → SignalR real-time recitation streaming hub
├── Features/Recitation/Services/               → LockedTranscriptAligner, LockedSpokenWordAdapter, WordComparisonEngine
├── Features/Common/SessionReflection/          → AI-generated reflections and coaching prompt builder
├── Features/PlanManagement/Plan/               → Plan CRUD & Reflection report feature slices
├── Features/PlanManagement/Session/            → GetTaskResult feature slice
├── Features/Profile/                           → Profile, avatar upload, onboarding, active plan slices
└── Features/Quran/Mutashabihat/Shared/         → Mutashabihat query service and endpoints
```

### Important DbContexts Reference
| Context | DB Provider | Primary Purpose |
|---|---|---|
| `AppDbContext` | SQL Server | Users, RefreshTokens, Plans, MemorizationSessions, ReviewTasks, RecitationResults, RecitationWordResults, Reports, GeneralReports |
| `QuranDbContext` | SQLite (`quran-metadata.sqlite`) | Read-only Quran metadata (Surahs, Juzs, Verses, Words, PageMetadata) |
| `ImlaeiDbContext` | SQLite (`imlaei.sqlite`) | Read-only Quran Imlaei orthography words for phonetic alignment |
| `MutashabihatDbContext` | SQLite (`mutashabihat.sqlite`) | Mutashabihat phrases, occurrences, and page links |

### Common Pitfalls to Avoid
1. **Live Recitation vs Free Recitation:** Use `/api/live-recitation/session/*` for plan tasks (saves results, updates reports & marks task complete). Use `/api/recitation/session/*` only for ad-hoc free recitation.
2. **Never run EF migrations against `QuranDbContext` or `ImlaeiDbContext`:** They map to pre-built static SQLite files.
3. **Only mistakes are saved in `RecitationWordResult`:** Correct words are not persisted to minimize database bloat.
4. **AI Service Fallback:** Always handle AI service unavailability gracefully without interrupting session termination or report endpoints.
5. **Always include ValueComparers for JSON-backed list properties in EF Core:** Modifying `List<int>` or `List<Day>` requires EF to detect changes via `SetValueComparer`.
6. **Register non-MediatR orchestrators in DI:** Orchestrators require explicit `builder.Services.AddScoped<TOrchestrator>()` in `Program.cs`.
