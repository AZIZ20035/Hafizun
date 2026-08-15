# AI_CONTEXT_BACKEND.md — Hafizun Backend Reference

> **Purpose:** Primary AI-readable reference for the Hafizun backend. Read this before starting any backend task. Do not rewrite from assumptions — use the codebase as truth.
>
> **Last inspected:** 2026-08-13 | **Runtime:** .NET 10 / ASP.NET Core Minimal APIs

---

## 1. Backend Overview

Hafizun is an Arabic Quran memorization, revision, and recitation companion app. The backend is a RESTful and real-time API that:

- **Authenticates and manages users:** Identity (email/password + email confirmation + Google OAuth), JWT tokens with hashed refresh token rotation, user profile updates (including avatar uploads), onboarding tour tracking, and current active plan selection.
- **Serves Quran domain data:** Metadata (Surahs, Juz), full Surah listings, Juz-to-Surah breakdowns, word-by-word Ayah details, and page metadata.
- **Analyzes Quranic Mutashabihat:** Queries matching/repeated Quranic phrases at both ayah and page levels against a dedicated SQLite database.
- **Manages memorization & revision plans:** Full CRUD lifecycle for custom plans (Create, List, Details, Edit, Soft Delete, and Paginated Review Tasks) with automatic session chunking and review task distribution.
- **Evaluates real-time Quran recitation (Live & Free):**
  - **Live Plan Recitation:** Sessions tied directly to active plan tasks (Memorization Sessions or Near/Far Review Tasks), loading page word bounds from `page_metadata`, auto-completing plan items upon completion, persisting session analytics & mistake snapshots (`RecitationResult` & `RecitationWordResult`), and orchestrating AI coaching feedback.
  - **Free Recitation:** Ad-hoc recitation sessions for specific Surah/Ayah ranges.
  - **Live Audio Streaming:** SignalR WebSockets connecting to an external Python ASR service (FastAPI/WebSocket), performing real-time word evaluation, Levenshtein distance matching, and state tracking.
- **Integrates AI Insights & Reflections:** Connects to an external AI service (`deepseek.v3.2` via ITI AI gateway) to generate weekly reflection reports and real-time post-session coaching comments.
- **Runs background automation:** Nightly Hangfire jobs: (1) batch-generate weekly review tasks per active plan, (2) daily expiry job that detects missed memorization session deadlines, decrements the plan's `ConsecutiveAbsenceBalance`, reschedules the same session, or closes the plan at -3. Plus periodic refresh token cleanup.

**Frontend:** Angular SPA on `http://localhost:4200`. Backend CORS policy (`FrontendPolicy`) supports `http://localhost:4200` with credentials enabled for SignalR.

### Major Domains Summary

| Domain | Status | Notes |
|---|---|---|
| Authentication (Register, Login, Refresh, Logout, Forgot/Reset Password, Email Confirm, Resend Confirm) | 🟢 Implemented | Identity + JWT (15-min) + SHA-256 refresh tokens |
| Google OAuth (Login, Register, Callbacks, Exchange) | 🟢 Implemented | Env var / config credentials, `/signin-google` callback |
| Profile Management (Details, Edit, Avatar Upload, Onboarding Flags, Set Current Plan) | 🟢 Implemented | Avatar stored in `wwwroot/uploads/profile-images/` |
| Quran Metadata & Ayahs (Surahs, Ayahs with Words, Juz-to-Surah mapping, PageMetadata) | 🟢 Implemented | SQLite-backed read-only metadata (`quran-metadata.sqlite`) |
| Quran Mutashabihat (Ayah and Page phrase match queries) | 🟢 Implemented | SQLite database (`mutashabihat.sqlite`) seeded from JSON seed data |
| Plan Management (Create, List, Details, Edit, Delete, Paginated Review Tasks) | 🟢 Implemented | Full CRUD, transactional orchestration, soft deletes |
| Free Recitation (Session start/end without plan task linkage) | 🟢 Implemented | In-memory evaluation and streaming |
| Live Plan Recitation (Task-bound session start/end + persistence + task completion) | 🟢 Implemented | Page-driven word loading, `RecitationResult` & `RecitationWordResult` persistence, task status updates |
| AI Service & Session Reflections / Reports | 🟢 Implemented | `IAiService` via ITI gateway (`deepseek.v3.2`), `GenerateWeeklyReflectionHandler`, `EndLiveSessionOrchestrator` AI coaching |
| Real-Time ASR Streaming (SignalR Hub + Python WebSocket) | 🟢 Implemented | `/hubs/recitation` streaming `pcm_f32le` audio chunks to Python ASR |
| Background Automation (Weekly review tasks, token cleanup) | 🟢 Implemented | Hangfire batch job (100 plans/batch) + `IHostedService` |
| Memorization Session Scheduling (availability, expiry, absence tracking, plan closure) | 🟢 Implemented | `AvailableAt`/`ExpireAt` on sessions; `ConsecutiveAbsenceBalance` on plans; `PlanStatus.Closed`; daily expiry Hangfire job at 00:05 Egypt time |

---

## 2. Tech Stack and Runtime Foundations

| Concern | Implementation | Details / Location |
|---|---|---|
| Runtime | **.NET 10 (`net10.0`)** | C# 13 / Minimal APIs |
| API Style | **ASP.NET Core Minimal APIs** | No MVC controllers; endpoint slices implement `IEndpoint` |
| ORM | **Entity Framework Core 10** | SQL Server + SQLite providers |
| Primary Database | **SQL Server** | `MonsterConnection` in `appsettings.json` (AppDbContext: Users, Tokens, Plans, Tasks, RecitationResults, RecitationWordResults, Reports) |
| Quran Metadata DB | **SQLite** | `quran-metadata.sqlite` in `Persistence/` (QuranDbContext: Surahs, Juzs, Verses, Words, PageMetadata) |
| Mutashabihat DB | **SQLite** | `mutashabihat.sqlite` in `Persistence/` (MutashabihatDbContext: Phrases, Occurrences, Links, Pages) |
| Identity & Auth | `Microsoft.AspNetCore.Identity` | `IdentityDbContext<AppUser>` |
| JWT Tokens | `Microsoft.AspNetCore.Authentication.JwtBearer` | HS256, 15-min lifetime, query-string auth support for SignalR `/hubs` |
| Refresh Tokens | Custom `RefreshTokens` table | SHA-256 hashed via `TokenHasherService`, 24h background cleanup |
| Real-time Streaming | **ASP.NET Core SignalR** | `RecitationHub` on `/hubs/recitation`, 256KB max message size |
| ASR Integration | **WebSocket Client (`ClientWebSocket`)** | Connects to external Python FastAPI/ASR service (`RecitationAsrOptions`) |
| AI Service Integration | **HttpClient (`IAiService` / `AiService`)** | Connects to external ITI AI API (`AiOptions`, model: `deepseek.v3.2`) |
| CQRS / Mediation | **MediatR 11** | Commands, Queries, Handlers auto-scanned from assembly |
| Validation | **FluentValidation 12** | Scanned from assembly via `AddValidatorsFromAssemblyContaining<Program>()` |
| Background Jobs | **Hangfire 1.8** with SQL Server storage | `WeeklyTasksJob` scheduled daily at midnight Egypt Standard Time |
| Email Delivery | SMTP via `SmtpEmailService` (Gmail) | Configured in `EmailSettings` |
| Rate Limiting | ASP.NET Core RateLimiter | `ForgotPasswordPolicy`: 5 req / 15 min per IP |
| Static Files | `UseStaticFiles()` | Serves `wwwroot/uploads/profile-images/` |
| Documentation | `Microsoft.AspNetCore.OpenApi` + Swagger UI | Development only (`/swagger`, `/openapi/v1.json`) |

**Key Configuration Sections (`appsettings.json`):**
- `ConnectionStrings:MonsterConnection` — SQL Server
- `ConnectionStrings:QuranConnection` — SQLite metadata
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
   - `EditPlanOrchestrator`: Handles plan update, session/task regeneration, and updated details loading.
   - `DeletePlanOrchestrator`: Coordinates soft-delete cascade across plan, sessions, and tasks.
   - `EndLiveSessionOrchestrator`: Coordinates live session finalization, persistence, task completion, and AI coaching reflection generation.
   - Orchestrators are registered in DI as `Scoped`.
4. **Envelope Standardization:**
   - Handlers return `RequestResult<T>` (`Common/Models/RequestResult.cs`).
   - Endpoints serialize HTTP responses as `EndpointResponse<T>` (`Common/Models/EndpointResponse.cs`).
   - Unhandled server exceptions (500) are intercepted by `ExceptionHandlingMiddleware` and returned as standard RFC 7807 `ProblemDetails`.

---

## 4. Project Structure

```
src/Hafizun/Hafizun/
├── Program.cs                                 ← DI registration, middleware pipeline, Hangfire, hubs, seeder
├── appsettings.json                           ← DB connections, JWT, ASR, AI, Email, Mutashabihat settings
├── Hafizun.csproj                             ← .NET 10 project file
├── Common/
│   ├── Constants/Routes/                      ← ApiRoutes partial classes (Plans, Profile, Quran, Recitation, LiveRecitation, Auth...)
│   ├── Contracts/                             ← IEndpoint, IJwtService, IAiService, IEmailService, ICurrentUser, etc.
│   ├── Enums/                                 ← ErrorCode (mapped to HTTP statuses)
│   ├── Extensions/                            ← EndpointExtensions, HangfireExtensions
│   ├── Middleware/                            ← ExceptionHandlingMiddleware
│   ├── Models/                                ← EndpointResponse<T>, RequestResult<T>, PagedResponse<T>, AiChatRequest/Response
│   ├── Options/                               ← JwtOptions, EmailSettings, RecitationAsrOptions, MutashabihatOptions, AiOptions
│   ├── Services/                              ← AiService, JwtService, RefreshTokenService, CurrentUser, TokenHasherService, OtpService...
│   └── Validation/                            ← PasswordValidationExtensions (StrongPassword validator)
├── Domain/
│   ├── Entities/                              ← AppUser, RefreshToken, Plan, PlanMemorizationSession, PlanReviewTask,
│   │                                              RecitationResult, RecitationWordResult, Report,
│   │                                              Juz, Surah, QuranVerse, Word, PageMetadata,
│   │                                              MutashabihatPhrase, MutashabihatPhraseOccurrence, AyahMutashabihatPhrase, QuranPage
│   └── Enums/                                 ← Day, PlanStatus, PlanItemStatus, ReviewType, WordStatus
├── Features/
│   ├── Authentication/
│   │   ├── ConfirmEmail/                      ← GET/POST /api/confirm-email
│   │   ├── ForgotPassword/                    ← POST /api/forgot-password (rate limited)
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
│   │   ├── StartLiveSession/                  ← POST /api/live-recitation/session/start (bound to TaskId/TaskType, loads page words)
│   │   └── EndLiveSession/                    ← DELETE /api/live-recitation/session/end/{sessionId} (EndLiveSessionOrchestrator)
│   ├── Recitation/ (Free Recitation & Hub Infrastructure)
│   │   ├── Asr/                               ← IPythonAsrClient, PythonAsrClient, PythonAsrClientFactory
│   │   ├── EndSession/                        ← DELETE /api/recitation/session/end/{sessionId} (free recitation)
│   │   ├── Enums/                             ← WordStatus (Correct, Wrong, Missing, Extra, Pending, Hidden)
│   │   ├── Hubs/                              ← RecitationHub (/hubs/recitation)
│   │   ├── Models/                            ← RecitationSession, SessionWord, SessionState, StreamingConnection
│   │   ├── Services/                          ← RecitationStreamingService, WordComparisonEngine, ArabicNormalizer...
│   │   ├── StartSession/                      ← POST /api/recitation/session/start (free recitation)
│   │   └── Stores/                            ← MemoryRecitationSessionStore, MemoryStreamingConnectionStore
│   ├── Common/
│   │   └── SessionReflection/                 ← GenerateWeeklyReflectionCommand/Handler/Response, WeeklyReflectionPromptBuilder
│   ├── PlanManagement/
│   │   ├── Plan/
│   │   │   ├── CreatePlan/                    ← POST /api/plans (CreatePlanOrchestrator)
│   │   │   ├── DeletePlan/                    ← DELETE /api/plans/{id} (DeletePlanOrchestrator, soft-delete cascade)
│   │   │   ├── EditPlan/                      ← PUT /api/plans/{id} (EditPlanOrchestrator, updates + regenerates items)
│   │   │   ├── GetAllPlans/                   ← GET /api/plans (summary cards for dashboard)
│   │   │   └── GetPlanDetails/                ← GET /api/plans/{id} (GetPlanDetailsOrchestrator)
│   │   ├── PlanMemorizationSession/
│   │   │   ├── Create/                        ← CreateMemorizationSessionCommand / Handler (chunking algorithm)
│   │   │   ├── Delete/                        ← DeleteMemorizationSessionsCommand / Handler (soft delete)
│   │   │   ├── Edit/                          ← EditMemorizationSessionsCommand / Handler (soft-delete old, add new)
│   │   │   └── GetByPlanId/                   ← GetPlanMemorizationSessionsQuery / Handler
│   │   └── PlanReviewTask/
│   │       ├── Close/Create/                  ← CloseCommand / CloseHandler (creates 7 NearReview tasks)
│   │       ├── Distant/Create/                ← CreateReviewTaskCommand / Handler, WeeklyTasksJob, GenerateWeeklyTasksOrchestrator
│   │       ├── Distant/Delete/                ← DeleteReviewTasksCommand / Handler (soft delete)
│   │       ├── Distant/Edit/                  ← EditReviewTasksCommand / Handler (soft-delete old, add new)
│   │       ├── GetByPlanId/                   ← GET /api/plans/{id}/review-tasks (GetPlanReviewTasksEndpoint, paginated)
│   │       └── GetMistakesByTaskId/           ← GET /api/plans/review-tasks/{taskId}/mistakes (errors grouped by page)
│   └── CheckHealth/                           ← GET /api/check-health
├── Persistence/
│   ├── AppDbContext.cs                        ← IdentityDbContext<AppUser> (Users, RefreshTokens, Plans, Sessions, ReviewTasks, RecitationResults, RecitationWordResults, Reports)
│   ├── QuranDbContext.cs                      ← SQLite DbContext (Surahs, Juzs, Verses, Words, PageMetadata)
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
      → Verifies user ownership and confirms task status == PlanItemStatus.Available
      → Reads Task.Pages list
      → Queries quranContext.PageMetadata to compute exact FirstWordId & LastWordId boundaries
      → Queries quranContext.Words for word tokens in range (builds SessionWord list with NormalizedText & PageNumber)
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
  → VadEvent, PartialTranscript, StableTranscript (WordComparisonEngine evaluates words)
  → Hub broadcasts WordEvaluationResult & StableTranscript to client
```

#### 3. End Live Session (`DELETE /api/live-recitation/session/end/{sessionId}?aborted={bool}`)
```
EndLiveSessionEndpoint
  → EndLiveSessionOrchestrator.OrchestrateAsync()
      → mediator.Send(EndLiveSessionCommand) → EndLiveSessionHandler
          → Validates session & LiveTaskId
          → Stops streaming, cleans up connection & memory session
          → If aborted == true: returns empty cancellation summary
          → Computes accuracy, total words, correct words, mistakes
          → Filters mistakes: instantiates RecitationWordResult records ONLY for incorrect words
          → Persists RecitationResult in AppDbContext (linked to PlanMemorizationSessionId or PlanReviewTaskId)
          → Updates underlying task: Status = PlanItemStatus.Completed, CompletedAt = UtcNow, Result = accuracy
          → AppDbContext.SaveChangesAsync()
      → Orchestrator invokes GenerateWeeklyReflectionCommand (ReflectionType.Session) via IAiService
          → WeeklyReflectionPromptBuilder constructs Arabic prompt with mistakes & surahs
          → IAiService (deepseek.v3.2) returns JSON with summary, focus areas, and advice
          → Maps AI feedback into AiCoachCommentDto list (praise/improvement/rule)
  → Returns 200 OK with EndLiveSessionResponse (Accuracy, SurahRanges, Mistake attention list, AI Coach Comments)
```

### C) Orchestrated Plan Lifecycle Flows

#### 1. Create Plan (`POST /api/plans`)
```
CreatePlanEndpoint.MapEndpoint()
  → Validates CreatePlanCommand
  → CreatePlanOrchestrator.OrchestrateAsync()
      → Begin DB Transaction (AppDbContext)
      → mediator.Send(CreatePlanCommand) → CreatePlanHandler
          → Resolves Surah/Juz/Page ranges via QuranDbContext
          → Persists Plan entity (saves to obtain Plan.Id)
      → mediator.Send(CreateReviewTaskCommand) → CreateReviewTaskHandler
          → Creates 7 FarReview tasks (staged in context)
      → mediator.Send(CreateMemorizationSessionCommand) → CreateMemorizationSessionHandler
          → Chunks memorization pages into sessions (staged in context)
      → AppDbContext.SaveChangesAsync() (flushes sessions + review tasks)
      → Commit Transaction
  → Returns 200 OK with CreatePlanResponse
```

#### 2. Edit Plan (`PUT /api/plans/{id}`)
```
EditPlanEndpoint.MapEndpoint()
  → Validates EditPlanCommand
  → EditPlanOrchestrator.OrchestrateAsync()
      → Begin DB Transaction (AppDbContext)
      → mediator.Send(EditPlanCommand) → EditPlanHandler
          → Updates Plan metadata & re-resolves pages from QuranDbContext
          → Sets NextGenerationDate = UtcNow + 7 days, UpdatedAt = UtcNow
      → mediator.Send(EditMemorizationSessionsCommand) → EditMemorizationSessionsHandler
          → Soft-deletes existing active sessions
          → Generates and adds new sessions with sequential OrderIndex
      → mediator.Send(EditReviewTasksCommand) → EditReviewTasksHandler
          → Soft-deletes existing active review tasks
          → Generates and adds 7 new FarReview tasks
      → AppDbContext.SaveChangesAsync()
      → GetPlanDetailsOrchestrator.OrchestrateAsync() loads updated plan graph
      → Commit Transaction
  → Returns 200 OK with EditPlanResponse
```

#### 3. Soft Delete Plan (`DELETE /api/plans/{id}`)
```
DeletePlanEndpoint.MapEndpoint()
  → DeletePlanOrchestrator.OrchestrateAsync()
      → Begin DB Transaction
      → mediator.Send(DeleteMemorizationSessionsCommand) → Soft-deletes sessions
      → mediator.Send(DeleteReviewTasksCommand) → Soft-deletes review tasks
      → mediator.Send(DeletePlanCommand) → Sets plan.IsDeleted = true, DeletedAt = UtcNow
      → AppDbContext.SaveChangesAsync()
      → Commit Transaction
  → Returns 200 OK with DeletePlanResponse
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
| `PlanMemorizationSession` | `Guid` (Id) | `PlanId`, `OrderIndex`, `Pages` (JSON `List<int>`), `Status` (`Locked`/`Available`/`Completed`), `AvailableAt` (UTC, nullable), `ExpireAt` (UTC, nullable — end-of-day Egypt time converted to UTC), `CompletedAt`, `IsDeleted`, `DeletedAt` |
| `PlanReviewTask` | `Guid` (Id) | `PlanId`, `OrderIndex`, `ReviewType` (`FarReview`/`NearReview`), `Pages` (JSON `List<int>`), `Status`, `AvailableAt`, `ExpireAt`, `CompletedAt`, `Result`, `IsDeleted`, `DeletedAt` |
| `RecitationResult` | `Guid` (Id) | `UserId`, `PlanMemorizationSessionId` (nullable FK), `PlanReviewTaskId` (nullable FK), `AccuracyPercentage`, `TotalWords`, `CorrectWords`, `MistakeCount`, `DurationTicks`, `StartedAt`, `CompletedAt` |
| `RecitationWordResult` | `Guid` (Id) | `RecitationResultId` (FK), `GlobalIndex`, `PageNumber`, `SurahNumber`, `AyahNumber`, `WordNumber`, `ExpectedWord`, `SpokenWord`, `Status` (Only persisted for mistakes) |
| `Report` | `Guid` (Id) | `PlanId` (FK), `Summary`, `BestPracticeTimeRecommendation`, `FocusAreas`, `NextSessionAdvice`, `CreatedAt` |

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

### 3. `MutashabihatDbContext` (SQLite — `mutashabihat.sqlite`)
Dedicated SQLite database for repeated Quranic phrases (Mutashabihat).

| DbSet | Entity | Purpose |
|---|---|---|
| `Phrases` | `MutashabihatPhrase` | Normalized mutashabihat phrase text and summary metadata |
| `Occurrences` | `MutashabihatPhraseOccurrence` | Specific occurrences of phrases across Surah, Ayah, Page, and word positions |
| `AyahPhraseLinks` | `AyahMutashabihatPhrase` | Cross-reference link between Ayahs and Phrase IDs |
| `QuranPages` | `QuranPage` | Quran page metadata and bounds |

> **Seeding:** `MutashabihatDataSeeder` seeds `mutashabihat.sqlite` from JSON seed files in `Persistence/SeedData/` if `Mutashabihat:SeedOnStartup` is enabled in `appsettings.json`. Migrations for this context reside in `Migrations/Mutashabihat/`.

---

## 7. Authentication and Authorization

### Identity Configuration
- Password requirements: Min 8 chars, uppercase, lowercase, digit, non-alphanumeric.
- Email confirmation required: `RequireConfirmedEmail = true`.
- Account lockout: 5 failed attempts locks the account for 5 minutes.
- Email token lifetime: Configured to 24 hours via `DataProtectionTokenProviderOptions`.

### JWT & Tokens
- Access token: HS256 signed, **15-minute** expiration.
- Claims: `NameIdentifier` (UserId), `Name` (UserName), `Email`, `"FullName"`.
- SignalR WebSocket Auth: Standard headers are not supported by browser WebSockets; the client passes the JWT as `?access_token=...`. `Program.cs` intercepts this query parameter in `JwtBearerEvents.OnMessageReceived` when the path begins with `/hubs`.
- Refresh tokens: Stored as SHA-256 hashes (`TokenHasherService`). The hosted service `RefreshTokenCleanupService` runs every 24 hours to purge expired or revoked tokens.

---

## 8. Plan Domain Overview

### Domain Relationships

```
Plan (1) ───< (Many) PlanMemorizationSession
Plan (1) ───< (Many) PlanReviewTask
Plan (1) ───< (Many) Report
AppUser (1) ───< (Many) Plan
AppUser (1) ───< (Many) RecitationResult
PlanMemorizationSession (1) ───< (Many) RecitationResult
PlanReviewTask (1) ───< (Many) RecitationResult
RecitationResult (1) ───< (Many) RecitationWordResult
```

### Review Types & Rules
- `ReviewType.FarReview`: Distant revision tasks created automatically upon plan creation, plan edit, and regenerated weekly via Hangfire.
  - Exactly 7 FarReview tasks are created per cycle.
  - Review pages are divided evenly among the 7 tasks.
  - `AvailableAt` progresses from `CreatedAt + i days` (day 0 through 6).
  - `ExpireAt` is set to `CreatedAt + 7 days`.
- `ReviewType.NearReview`: Close revision tasks generated via `CloseHandler` (`PlanManagement/PlanReviewTask/Close/Create/CloseCommand.cs`).
  - Creates 7 tasks spanning all resolved review pages.
  - `AvailableAt` is set to `CreatedAt.AddDays(i + 1)`.
  - `ExpireAt` expires exactly 1 day after `AvailableAt`.

### Soft Deletion
All plan entities (`Plan`, `PlanMemorizationSession`, `PlanReviewTask`) implement `IsDeleted` (`bool`) and `DeletedAt` (`DateTime?`, UTC). Deleting a plan cascades soft-deletion to all its sessions and review tasks.

---

## 9. Key Feature Workflows

### 1. Live Recitation Endpoints (`Features/LiveRecitation`)

| Endpoint | Method | Auth | Details |
|---|---|---|---|
| `/api/live-recitation/session/start` | POST | JWT | Starts live recitation session bound to `taskId` & `taskType`. Loads words via `PageMetadata` and returns `sessionId`, `surahRanges`, and `words`. |
| `/api/live-recitation/session/end/{sessionId}` | DELETE | JWT | Ends live recitation session (`?aborted=true/false`). Saves `RecitationResult`, persists mistake `RecitationWordResult` items, marks plan task completed, and generates AI coaching comments. |

### 2. Free Recitation Endpoints & Real-Time Hub (`Features/Recitation`)

| Endpoint / Hub | Protocol | Auth | Details |
|---|---|---|---|
| `/api/recitation/session/start` | POST | JWT | Ad-hoc free recitation session start for given Surah and Ayah range |
| `/api/recitation/session/end/{sessionId}` | DELETE | JWT | Ends free recitation session without persisting plan task completion |
| `/hubs/recitation` | SignalR | JWT (`?access_token=`) | Real-time WebSocket audio streaming and live evaluation events |

### 3. AI Service & Session Reflections (`Features/Common/SessionReflection`)

- `IAiService`: Connects to `http://apiaccess.iti.net.eg/api/v1/student/chat` using model `deepseek.v3.2` with `SBG_API_KEY`.
- `GenerateWeeklyReflectionCommand`: Generates structured Arabic reflection analysis (`ReflectionType.Session` or `ReflectionType.Revision`).
- Invoked automatically in `EndLiveSessionOrchestrator` to generate `AiCoachComments` (`praise`, `improvement`, `rule`).

### 4. Plan Management Endpoints

| Endpoint | Method | Auth | Purpose |
|---|---|---|---|
| `/api/plans` | POST | JWT | Creates a new custom plan with sessions & 7 FarReview tasks |
| `/api/plans` | GET | JWT | Returns list of lightweight plan summaries (`GetAllPlansResponse`) |
| `/api/plans/{id}` | GET | JWT | Returns detailed plan graph including sessions and review tasks |
| `/api/plans/{id}` | PUT | JWT | Edits plan metadata and regenerates active sessions & review tasks |
| `/api/plans/{id}` | DELETE | JWT | Cascade soft-deletes plan, sessions, and review tasks |
| `/api/plans/{id}/review-tasks` | GET | JWT | Paginated list of review tasks (`pageNumber`, `pageSize`) |
| `/api/plans/review-tasks/{taskId}/mistakes` | GET | JWT | Per-page grouped mistake details for completed review tasks |

### 5. Profile Endpoints

| Endpoint | Method | Auth | Details |
|---|---|---|---|
| `/api/profile/details` | GET | JWT | Returns user profile, `hasCompletedDashboardOnboarding`, `hasCompletedPlanWizardTour`, and `currentPlanId` |
| `/api/profile/edit` | PUT | JWT | Updates profile info with unique username verification and password check |
| `/api/profile/image` | PUT | JWT | Uploads profile image (`multipart/form-data`) to `wwwroot/uploads/profile-images/` |
| `/api/profile/onboarding` | PATCH | JWT | Marks `"dashboard"` or `"planWizard"` tour completed |
| `/api/profile/current-plan` | PUT | JWT | Sets active `currentPlanId` after verifying ownership |

### 6. Quran & Mutashabihat Endpoints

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
| Live recitation task must exist, belong to user, and be `Available` | `StartLiveSessionHandler` | Enforced |
| Live recitation session end marks task `Completed` and sets completion timestamp & score | `EndLiveSessionHandler` | Enforced |
| Persist only incorrect words to `RecitationWordResult` table (optimizes DB storage) | `EndLiveSessionHandler` | Enforced |
| PlanName required, max 200 chars | `CreatePlanValidator`, `EditPlanValidator` | Enforced |
| PagesCountPerSession > 0 | `CreatePlanValidator`, `EditPlanValidator` | Enforced |
| At least one memorization day required (`Day` enum) | `CreatePlanValidator`, `EditPlanValidator` | Enforced |
| At least one content source across 6 inputs | `CreatePlanValidator`, `EditPlanValidator` | Enforced |
| Surah IDs (1–114), Juz Numbers (1–30), Page Numbers (1–604) | FluentValidation validators across slices | Enforced |
| Resolved Quran pages are deduplicated and sorted ascending | `ResolvePages()` in handlers | Enforced |
| Remainder pages go to earliest memorization sessions | `CreateMemorizationSessionHandler`, `EditMemorizationSessionsHandler` | Enforced |
| Exactly 7 FarReview tasks generated per weekly cycle | `CreateReviewTaskHandler`, `EditReviewTasksHandler` | Enforced |
| Plan soft delete cascades to sessions and review tasks | `DeletePlanOrchestrator` | Enforced |
| Setting current plan verifies user ownership | `SetCurrentPlanHandler` | Enforced |
| Username update checks uniqueness against active users | `EditProfileHandler` | Enforced |
| Email confirmation required before login | Identity options (`RequireConfirmedEmail = true`) | Enforced |
| Rate limiting on forgot-password (5 req / 15 min per IP) | `ForgotPasswordPolicy` rate limiter | Enforced |
| SignalR audio chunks must be valid `pcm_f32le` within size limits | `RecitationHub`, `RecitationAsrOptions.MaxPcmChunkBytes` | Enforced |
| AI API Key must be set in `SBG_API_KEY` environment variable | `AiService` | Enforced |
| Weekly review task regeneration runs in batches of 100 plans | `GenerateWeeklyTasksOrchestrator` | Enforced |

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

#### DELETE `/api/live-recitation/session/end/{sessionId}?aborted={bool}` (Response Data)
```typescript
interface EndLiveSessionResponse {
  sessionId: string;
  surahId: number;
  surahName: string;
  startAyah: number;
  endAyah: number;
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

#### GET `/api/plans/review-tasks/{taskId}/mistakes` (Response Data)

> **Data source:** `RecitationWordResult` (word coordinates + status) joined through `RecitationResult`
> (user isolation + source classification). All historical sessions for the authenticated user are
> searched — NOT only the result linked to the current `ReviewTaskId`.

```typescript
interface GetReviewTaskMistakesResponse {
  // Total historical mistake occurrences across all pages.
  // A single word recited incorrectly in 3 sessions counts as 3.
  totalMistakes: number;
  pages: {
    pageNumber: number;
    hasErrors: boolean;
    // "لا توجد أخطاء في هذه الصفحة" when hasErrors is false
    emptyMessage: string;
    ayahs: {
      surahNumber: number;
      surahNameArabic: string;
      ayahNumber: number;
      // Distinct word positions with at least one historical mistake
      words: {
        globalIndex: number;
        wordNumber: number;
        expectedWord: string;
        // All historical occurrences for this word; ordered oldest → newest
        occurrences: {
          recitationResultId: string;
          // "Memorization" | "Review" | "Unknown"
          sourceType: string;
          // "حفظ" | "مراجعة" | "غير محدد"
          sourceTypeArabic: string;
          sourceSessionId: string | null;     // PlanMemorizationSessionId if Memorization
          sourceReviewTaskId: string | null;  // PlanReviewTaskId if Review (may differ from requested taskId)
          occurredAt: string;                 // ISO-8601 UTC
          spokenWord: string | null;
          status: number;                     // WordStatus: 2=Wrong, 3=Missing, 4=Extra
        }[];
      }[];
    }[];
  }[];
}
```

**Source classification rule (server-enforced):**
- `PlanMemorizationSessionId` set + `PlanReviewTaskId` null → `SourceType = "Memorization"`
- `PlanReviewTaskId` set + `PlanMemorizationSessionId` null → `SourceType = "Review"`
- Both null or both set → `SourceType = "Unknown"` (data integrity anomaly, row included with classification)

**Empty-page guarantee:** Every page in `task.Pages` appears in the response even if it has
no historical mistakes (`hasErrors=false`, `ayahs=[]`).

**Repeated-mistake behavior:** Same word appearing wrong in N sessions produces N occurrences.
No `Distinct()` collapses historical records.



---

## 11b. Memorization Session Scheduling — Feature Summary (2026-08-13)

### Entity Changes
- **`Plan.ConsecutiveAbsenceBalance`** (`int`, default 0, range `[-3, 0]`): decremented on each missed deadline, incremented toward 0 on success, triggers `PlanStatus.Closed` at -3.
- **`PlanMemorizationSession.AvailableAt`** (`DateTime?` UTC): set when a session becomes Available.
- **`PlanMemorizationSession.ExpireAt`** (`DateTime?` UTC): end-of-day Egypt time (23:59:59.999 local → UTC) for the next selected memorization weekday strictly after the reference date.
- **`PlanStatus.Closed`**: new enum value — plan auto-closed after 3 consecutive missed deadlines.

### Migration
**`20260813154000_AddMemorizationSchedulingFields`** — adds `ConsecutiveAbsenceBalance` to `Plans` (default 0), `AvailableAt`/`ExpireAt` to `PlanMemorizationSessions` (nullable), and `IX_PlanMemorizationSessions_Status_ExpireAt` composite index.

### Scheduling Rules
- **First session initialization** (CreatePlan, EditPlan): first session → `Available`, `AvailableAt = UtcNow`, `ExpireAt = next selected memorization day strictly after today's Egypt date`. All other sessions → `Locked`.
- **Strictly-after rule**: the reference date itself is NEVER chosen even if it matches a selected day.
- **Expiry clock**: 23:59:59.999 Egypt local time → UTC (stored in `ExpireAt`).
- **Success (AccuracyPercentage ≥ 90)**: mark current session Completed; recover `ConsecutiveAbsenceBalance += 1` (never positive); unlock exactly one next Locked session with new `ExpireAt`.
- **Failed attempt (AccuracyPercentage < 90)**: keep current session Available; move its `ExpireAt` to next selected day; do NOT change absence balance; do NOT unlock next session.
- **CRITICAL**: A missed/expired session NEVER unlocks the next session. The same session remains Available and receives the next eligible deadline.

### Hangfire Jobs
| Job | ID | Schedule | Responsibility |
|---|---|---|---|
| `WeeklyTasksJob` | "Generate Weekly Tasks" | Daily 00:00 Egypt | Generates FarReview tasks |
| `ProcessExpiredMemorizationSessionsJob` | "Process Expired Memorization Sessions" | Daily 00:05 Egypt | Detects overdue Available sessions, decrements absence balance, reschedules or closes plan |

### Named Constants
- `MemorizationSchedulingConstants.PassThreshold = 90.0` (double)
- `MemorizationSchedulingConstants.ClosureAbsenceBalance = -3` (int)

### Shared Helper
- `Common/Services/EgyptDateTimeHelper.cs` — static Egypt-time date helper. `ToEgyptDate()`, `NowEgyptDate()`, `NextSelectedDayAfter()`, `EndOfDayEgyptUtc()`, `ComputeExpireAtUtc()`, `UtcNow()`.

### Start Protection
- `StartLiveSessionHandler` blocks starting a memorization session when `plan.Status == PlanStatus.Closed`.

### API Contract
- **No new endpoints added.** Existing plan/session response DTOs now implicitly include `status`, `availableAt`, `expireAt` via existing session projection if updated in `GetPlanDetails` orchestrator.
- Frontend can use `expireAt` and `session.status` for deadline display. `absenceBalance` is an internal field — not currently exposed in the public API.

### Future Work
- Manual plan reactivation (reopening a Closed plan) is not implemented.
- The `CloseHandler` (NearReview) is still not wired into plan creation/edit orchestrators.

---

## 12. Current Mismatches / Risks / Technical Debt

### ✅ RESOLVED ITEMS
- **Live Recitation Integration:** Task-bound session initialization (`StartLiveSessionEndpoint`), page metadata resolution, database persistence (`RecitationResult` & `RecitationWordResult`), and plan task completion are fully implemented.
- **AI Coaching Integration:** `IAiService` and `EndLiveSessionOrchestrator` generate real-time coaching comments for completed live recitation sessions.
- **Review Task Mistakes — corrected cross-session query:** `GetReviewTaskMistakesHandler` was rewritten to query **all** `RecitationWordResults` for the authenticated user whose `PageNumber` is in the task's pages. It no longer restricts to the latest `RecitationResult` linked to the requested `ReviewTaskId`. Source classification (`Memorization`/`Review`) and repeated-occurrence preservation are now correct.
- **Word Result Optimization:** Only incorrect words (`WordStatus.Wrong`, `Missing`, `Extra`) are saved to `RecitationWordResults` to optimize SQL database storage.
- **GetAllPlans, EditPlan, DeletePlan, and Paginated Review Tasks:** Fully implemented and orchestrated.
- **Onboarding and Active Plan Flags:** Fully implemented on `AppUser` and exposed via `/api/profile/details`, `/api/profile/onboarding`, and `/api/profile/current-plan`.

### ⚠️ Active Technical Debt and Architectural Caveats

1. **`CloseHandler` (`NearReview`) is not hooked into Plan Creation/Edit Orchestrators:**
   - `CloseHandler` exists and generates 7 `NearReview` tasks, but neither `CreatePlanOrchestrator` nor `EditPlanOrchestrator` invokes `CloseCommand`. Currently, plan creation generates only `FarReview` tasks.
2. **AI Service API Key Dependency:**
   - `AiService` requires the `SBG_API_KEY` environment variable. If missing or invalid, AI reflection calls log a warning and fall back gracefully without failing the session end endpoint.
3. **External Python ASR Dependency:**
   - Recitation real-time audio evaluation requires an active WebSocket server running the Python ASR service at `RecitationAsr:BaseUrl`.
4. **CORS Policy Hardcoded for Local Development:**
   - `FrontendPolicy` allows `http://localhost:4200` with credentials. Must be updated to support environment-specific domain origins before production deployment.
5. **Plaintext Connection String in `appsettings.json`:**
   - Database credentials in `MonsterConnection` should be migrated to environment variables or secret managers in production.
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
- **NEVER** run migrations against `QuranDbContext` — it is mapped to a static read-only SQLite file.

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
| Review Task Mistakes by Page | 🟢 Implemented | GET `/api/plans/review-tasks/{taskId}/mistakes` (grouped by page/ayah with empty-state) |
| Distant Review Tasks (FarReview) | 🟢 Implemented | 7 tasks created per weekly cycle |
| Close Review Tasks (NearReview) | 🟡 Partial | `CloseHandler` implemented; not yet invoked in main plan creation flow |
| Free Recitation | 🟢 Implemented | POST `/api/recitation/session/start` & DELETE `/session/end/{sessionId}` |
| Live Plan Recitation | 🟢 Implemented | POST `/api/live-recitation/session/start` & DELETE `/session/end/{sessionId}` (task-bound, persists results, marks task completed) |
| Recitation Real-Time Streaming | 🟢 Implemented | SignalR hub `/hubs/recitation` connected to Python ASR service |
| AI Service Integration | 🟢 Implemented | `IAiService` calling `http://apiaccess.iti.net.eg/api/v1/student/chat` (`deepseek.v3.2`) |
| AI Coaching & Session Reflections | 🟢 Implemented | `GenerateWeeklyReflectionHandler` and `EndLiveSessionOrchestrator` |
| Hangfire Weekly Task Job | 🟢 Implemented | Daily at midnight Egypt time, processes 100 plans per batch |
| Refresh Token Cleanup Service | 🟢 Implemented | Runs every 24h as `IHostedService` |

---

## 15. Quick Reference Cheat Sheet

### Key Entry Points
```
src/Hafizun/Hafizun/
├── Program.cs                                  → DI, middleware order, SignalR hub mapping, Hangfire registration
├── Common/Constants/Routes/ApiRoutes.cs        → All route definitions (partial classes)
├── Persistence/AppDbContext.cs                 → Primary EF Core DbContext (SQL Server)
├── Persistence/QuranDbContext.cs               → Read-only Quran SQLite DbContext
├── Persistence/MutashabihatDbContext.cs        → Mutashabihat SQLite DbContext
├── Features/LiveRecitation/                    → Task-bound Live Recitation endpoints & orchestrator
├── Features/Recitation/Hubs/RecitationHub.cs   → SignalR real-time recitation streaming hub
├── Features/Common/SessionReflection/          → AI-generated reflections and coaching prompt builder
├── Features/PlanManagement/Plan/               → Plan CRUD feature slices
├── Features/Profile/                           → Profile, avatar upload, onboarding, active plan slices
└── Features/Quran/Mutashabihat/Shared/         → Mutashabihat query service and endpoints
```

### Important DbContexts Reference
| Context | DB Provider | Primary Purpose |
|---|---|---|
| `AppDbContext` | SQL Server | Users, RefreshTokens, Plans, MemorizationSessions, ReviewTasks, RecitationResults, RecitationWordResults, Reports |
| `QuranDbContext` | SQLite (`quran-metadata.sqlite`) | Read-only Quran metadata (Surahs, Juzs, Verses, Words, PageMetadata) |
| `MutashabihatDbContext` | SQLite (`mutashabihat.sqlite`) | Mutashabihat phrases, occurrences, and page links |

### Common Pitfalls to Avoid
1. **Live Recitation vs Free Recitation:** Use `/api/live-recitation/session/*` for plan tasks (saves results & marks task complete). Use `/api/recitation/session/*` only for ad-hoc free recitation.
2. **Never run EF migrations against `QuranDbContext`:** It maps to a pre-built static SQLite file.
3. **Only mistakes are saved in `RecitationWordResult`:** Correct words are not persisted to minimize database bloat.
4. **AI Service Fallback:** Always handle AI service unavailability gracefully without interrupting the session termination flow.
5. **Always include ValueComparers for JSON-backed list properties in EF Core:** Modifying `List<int>` or `List<Day>` requires EF to detect changes via `SetValueComparer`.
6. **Register non-MediatR orchestrators in DI:** Orchestrators require explicit `builder.Services.AddScoped<TOrchestrator>()` in `Program.cs`.
