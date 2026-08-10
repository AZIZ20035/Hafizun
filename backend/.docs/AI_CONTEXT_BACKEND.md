# AI_CONTEXT_BACKEND.md — Hafizun Backend Reference

> **Purpose:** Primary AI-readable reference for the Hafizun backend. Read this before starting any backend task. Do not rewrite from assumptions — use the codebase as truth.
>
> **Last inspected:** 2026-08-11 | **Runtime:** .NET 10 / ASP.NET Core Minimal APIs

---

## 1. Backend Overview

Hafizun is an Arabic Quran memorization, revision, and recitation companion app. The backend is a RESTful and real-time API that:

- **Authenticates and manages users:** Identity (email/password + email confirmation + Google OAuth), JWT tokens with hashed refresh token rotation, user profile updates (including avatar uploads), onboarding tour tracking, and current active plan selection.
- **Serves Quran domain data:** Metadata (Surahs, Juz), full Surah listings, Juz-to-Surah breakdowns, and word-by-word Ayah details.
- **Analyzes Quranic Mutashabihat:** Queries matching/repeated Quranic phrases at both ayah and page levels against a dedicated SQLite database.
- **Manages memorization & revision plans:** Full CRUD lifecycle for custom plans (Create, List, Details, Edit, Soft Delete, and Paginated Review Tasks) with automatic session chunking and review task distribution.
- **Evaluates real-time Quran recitation:** Live audio streaming via SignalR WebSockets connecting to an external Python ASR service (FastAPI/WebSocket), performing real-time word evaluation, Levenshtein distance matching, and state tracking.
- **Runs background automation:** Nightly Hangfire job to batch-generate weekly review tasks per active plan, plus periodic refresh token cleanup.

**Frontend:** Angular SPA on `http://localhost:4200`. Backend CORS policy (`FrontendPolicy`) supports `http://localhost:4200` with credentials enabled for SignalR.

### Major Domains Summary

| Domain | Status | Notes |
|---|---|---|
| Authentication (Register, Login, Refresh, Logout, Forgot/Reset Password, Email Confirm, Resend Confirm) | 🟢 Implemented | Identity + JWT (15-min) + SHA-256 refresh tokens |
| Google OAuth (Login, Register, Callbacks, Exchange) | 🟢 Implemented | Env var / config credentials, `/signin-google` callback |
| Profile Management (Details, Edit, Avatar Upload, Onboarding Flags, Set Current Plan) | 🟢 Implemented | Avatar stored in `wwwroot/uploads/profile-images/` |
| Quran Metadata & Ayahs (Surahs, Ayahs with Words, Juz-to-Surah mapping) | 🟢 Implemented | SQLite-backed read-only metadata |
| Quran Mutashabihat (Ayah and Page phrase match queries) | 🟢 Implemented | SQLite database seeded from JSON seed data |
| Plan Management (Create, List, Details, Edit, Delete, Paginated Review Tasks) | 🟢 Implemented | Full CRUD, transactional orchestration, soft deletes |
| Recitation & Live ASR (Session lifecycle + SignalR streaming to Python ASR) | 🟢 Implemented | Real-time audio forwarding, word comparison engine, VAD & transcript events |
| Background Automation (Weekly review tasks, token cleanup) | 🟢 Implemented | Hangfire batch job (100 plans/batch) + IHostedService |

---

## 2. Tech Stack and Runtime Foundations

| Concern | Implementation | Details / Location |
|---|---|---|
| Runtime | **.NET 10 (`net10.0`)** | C# 13 / Minimal APIs |
| API Style | **ASP.NET Core Minimal APIs** | No MVC controllers; endpoint slices implement `IEndpoint` |
| ORM | **Entity Framework Core 10** | SQL Server + SQLite providers |
| Primary Database | **SQL Server** | `MonsterConnection` in `appsettings.json` (AppDbContext) |
| Quran Metadata DB | **SQLite** | `quran-metadata.sqlite` in `Persistence/` (QuranDbContext: Surahs, Juzs, Verses, Words) |
| Mutashabihat DB | **SQLite** | `mutashabihat.sqlite` in `Persistence/` (MutashabihatDbContext: Phrases, Occurrences, Links, Pages) |
| Identity & Auth | `Microsoft.AspNetCore.Identity` | `IdentityDbContext<AppUser>` |
| JWT Tokens | `Microsoft.AspNetCore.Authentication.JwtBearer` | HS256, 15-min lifetime, query-string auth support for SignalR `/hubs` |
| Refresh Tokens | Custom `RefreshTokens` table | SHA-256 hashed via `TokenHasherService`, 24h background cleanup |
| Real-time Streaming | **ASP.NET Core SignalR** | `RecitationHub` on `/hubs/recitation`, 256KB max message size |
| ASR Integration | **WebSocket Client (`ClientWebSocket`)** | Connects to external Python FastAPI/ASR service (`RecitationAsrOptions`) |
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
- `RecitationAsr` — Python ASR WebSocket URL, model, preset, audio encoding (`pcm_f32le`), sample rate (`16000`), timeouts
- `Mutashabihat` — `SourceDirectory` (`Persistence/SeedData`), `SeedOnStartup` (`true`/`false`)

---

## 3. Architecture Style

**Vertical Slice Architecture:** Features are grouped by business capability inside `Features/`. There is no traditional multi-tier service/repository layer. Slices directly interact with DbContexts, external clients, or MediatR commands/queries.

### Core Architectural Principles:
1. **Self-Contained Slices:** Each slice folder contains its endpoint, request/response DTOs, MediatR command/query, handler, and validator.
2. **Endpoint Discovery:** All HTTP endpoints implement `IEndpoint` (`Common/Contracts/IEndpoint.cs`). `AddEndpoints(assembly)` and `MapEndpoints()` automatically discover and map them during startup.
3. **Orchestrators for Multi-Step Transactions:** When a write operation spans multiple sub-slices (such as `CreatePlan`, `EditPlan`, or `DeletePlan`), a dedicated Orchestrator coordinates MediatR commands inside a single `AppDbContext` database transaction. Orchestrators are registered in DI as `Scoped`.
4. **Envelope Standardization:**
   - Handlers return `RequestResult<T>` (`Common/Models/RequestResult.cs`).
   - Endpoints serialize HTTP responses as `EndpointResponse<T>` (`Common/Models/EndpointResponse.cs`).
   - Unhandled server exceptions (500) are intercepted by `ExceptionHandlingMiddleware` and returned as standard RFC 7807 `ProblemDetails`.

---

## 4. Project Structure

```
src/Hafizun/Hafizun/
├── Program.cs                                 ← DI registration, middleware pipeline, Hangfire, hubs, seeder
├── appsettings.json                           ← DB connections, JWT, ASR, Email, Mutashabihat settings
├── Hafizun.csproj                             ← .NET 10 project file
├── Common/
│   ├── Constants/Routes/                      ← ApiRoutes partial classes (Plans, Profile, Quran, Recitation, Auth...)
│   ├── Contracts/                             ← IEndpoint, IJwtService, IEmailService, ICurrentUser, etc.
│   ├── Enums/                                 ← ErrorCode (mapped to HTTP statuses)
│   ├── Extensions/                            ← EndpointExtensions, HangfireExtensions
│   ├── Middleware/                            ← ExceptionHandlingMiddleware
│   ├── Models/                                ← EndpointResponse<T>, RequestResult<T>, PagedResponse<T>
│   ├── Options/                               ← JwtOptions, EmailSettings, RecitationAsrOptions, MutashabihatOptions
│   ├── Services/                              ← JwtService, RefreshTokenService, CurrentUser, TokenHasherService, OtpService...
│   └── Validation/                            ← PasswordValidationExtensions (StrongPassword validator)
├── Domain/
│   ├── Entities/                              ← AppUser, RefreshToken, Plan, PlanMemorizationSession, PlanReviewTask,
│   │                                              Juz, Surah, QuranVerse, Word, MutashabihatPhrase,
│   │                                              MutashabihatPhraseOccurrence, AyahMutashabihatPhrase, QuranPage
│   └── Enums/                                 ← Day, PlanStatus, PlanItemStatus, ReviewType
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
│   ├── Recitation/
│   │   ├── Asr/                               ← IPythonAsrClient, PythonAsrClient, PythonAsrClientFactory
│   │   ├── EndSession/                        ← DELETE /api/recitation/session/end/{sessionId}
│   │   ├── Enums/                             ← WordStatus (Correct, Incorrect, Missed, Pending, etc.)
│   │   ├── Hubs/                              ← RecitationHub (/hubs/recitation)
│   │   ├── Models/                            ← RecitationSession, SessionWord, SessionState, StreamingConnection
│   │   ├── Services/                          ← RecitationStreamingService, WordComparisonEngine, ArabicNormalizer...
│   │   ├── StartSession/                      ← POST /api/recitation/session/start
│   │   └── Stores/                            ← MemoryRecitationSessionStore, MemoryStreamingConnectionStore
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
│   │       └── GetByPlanId/                   ← GET /api/plans/{id}/review-tasks (GetPlanReviewTasksEndpoint, paginated)
│   └── CheckHealth/                           ← GET /api/check-health
├── Persistence/
│   ├── AppDbContext.cs                        ← IdentityDbContext<AppUser> (Users, RefreshTokens, Plans, Sessions, ReviewTasks)
│   ├── QuranDbContext.cs                      ← SQLite DbContext (Surahs, Juzs, Verses, Words)
│   ├── MutashabihatDbContext.cs               ← SQLite DbContext (Phrases, Occurrences, AyahPhraseLinks, QuranPages)
│   ├── MutashabihatDataSeeder.cs              ← JSON seeder for Mutashabihat SQLite database
│   ├── SeedData/                              ← Seed JSON files for Mutashabihat
│   ├── quran-metadata.sqlite                  ← SQLite database file for Quran text & metadata
│   ├── mutashabihat.sqlite                    ← SQLite database file for Mutashabihat phrases
│   └── Configurations/                        ← EF Core entity configurations (ValueConverters & Comparers for JSON lists)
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

### B) Orchestrated Plan Lifecycle Flows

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

### C) Real-Time Recitation & ASR Streaming Lifecycle
```
1. Client calls POST /api/recitation/session/start (SurahNumber, StartAyah, EndAyah)
   → StartSessionHandler loads verses from QuranDbContext, initializes MemoryRecitationSessionStore
   → Returns SessionId

2. Client connects to SignalR Hub at /hubs/recitation?access_token=<JWT>
   → JwtBearerEvents intercepts query string token for /hubs and validates authentication

3. Client invokes Hub method StartStreaming(sessionId):
   → Ensures session ownership
   → RecitationStreamingService connects WebSocket to Python ASR service (wss://.../v1/ws/transcribe)
   → Waits for ASR session_ready event
   → Joins SignalR group for sessionId

4. Client streams audio: Hub method SendAudioChunk(float[] samples) or SendAudioChunkBase64(string)
   → Audio is converted to pcm_f32le bytes and forwarded over WebSocket to Python ASR

5. Python ASR pushes real-time events to RecitationStreamingService:
   → VadEvent → Hub broadcasts "VadEvent" to caller
   → PartialTranscript → Hub broadcasts "PartialTranscript"
   → StableTranscript / word_stable → WordComparisonEngine evaluates words against Quran text
       → Hub broadcasts "WordEvaluationResult" and "StableTranscript"
   → FinalTranscript → Hub broadcasts "FinalTranscript" and "UtteranceComplete"

6. Client invokes StopStreaming() or calls DELETE /api/recitation/session/end/{sessionId}
   → Flushes ASR, closes WebSocket, cleans up memory session store.
```

---

## 6. Persistence and Data Sources

### 1. `AppDbContext` (SQL Server — `MonsterConnection`)
Extends `IdentityDbContext<AppUser>`. Owns user accounts, authentication tokens, and all plan management entities.

| Entity | Primary Key | Key Fields / Features |
|---|---|---|
| `AppUser` | `string` (Id) | `FullName`, `ProfileImg`, `HasCompletedDashboardOnboarding`, `DashboardOnboardingCompletedAt`, `HasCompletedPlanWizardTour`, `PlanWizardTourCompletedAt`, `CurrentPlanId`, `IsDeleted`, `DeletedAt` |
| `RefreshToken` | `int` (Id) | `TokenHash` (SHA-256), `UserId`, `ExpiryDate`, `IsRevoked`, `IsUsed` |
| `Plan` | `Guid` (Id) | `UserId`, `PlanName`, `PagesCountPerSession`, `Status`, `MemorizationSessionDays` (JSON), `MemorizationSurahIds` (JSON), `MemorizationJuzNumbers` (JSON), `MemorizationPageNumbers` (JSON), `ReviewSurahIds` (JSON), `ReviewJuzNumbers` (JSON), `ReviewPageNumbers` (JSON), `NextGenerationDate`, `IsDeleted`, `DeletedAt` |
| `PlanMemorizationSession` | `Guid` (Id) | `PlanId`, `OrderIndex`, `Pages` (JSON `List<int>`), `Status` (`Locked`/`Available`/`Completed`), `CompletedAt`, `IsDeleted`, `DeletedAt` |
| `PlanReviewTask` | `Guid` (Id) | `PlanId`, `OrderIndex`, `ReviewType` (`FarReview`/`NearReview`), `Pages` (JSON `List<int>`), `Status`, `AvailableAt`, `ExpireAt`, `CompletedAt`, `Result`, `IsDeleted`, `DeletedAt` |

**JSON-Backed Value Converters:**
All `List<int>` and `List<Day>` columns in `Plan`, `PlanMemorizationSession`, and `PlanReviewTask` use custom EF Value Converters (`JsonSerializer`) and `ValueComparer<List<T>>` configured in `Persistence/Configurations/`.

**Indexes & Constraints:**
- `Plan.UserId`, `Plan.NextGenerationDate`
- `(PlanId, OrderIndex)` UNIQUE index on `PlanMemorizationSessions` and `PlanReviewTasks`
- Cascade soft-deletes handled at application/orchestrator level.

### 2. `QuranDbContext` (SQLite — `quran-metadata.sqlite`)
Read-only metadata database bundled in `Persistence/`.

| DbSet | Entity | Table | Purpose |
|---|---|---|---|
| `Surahs` | `Surah` | `surahs` | 114 Surahs (Name, NameArabic, StartPage, EndPage, TotalAyahs, RevelationType) |
| `Juzs` | `Juz` | `juzs` | 30 Juz (JuzNumber, StartSurah, StartAyah, EndSurah, EndAyah, StartPage, EndPage) |
| `Verses` | `QuranVerse` | `verses` | Complete Quran verses with SurahNumber, AyahNumber, PageNumber, and Arabic text |
| `Words` | `Word` | `words` | Word-by-word Quran text with SurahNumber, AyahNumber, WordNumber, text, simple text, and Uthmani script |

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

### Protected vs Anonymous Endpoints
- Protected endpoints use `.RequireAuthorization(new AuthorizeAttribute { AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme })` or `.RequireAuthorization()`.
- Public/anonymous endpoints use `.AllowAnonymous()` (e.g., `GET /api/quran/metadata`, Mutashabihat search endpoints, Auth endpoints).

---

## 8. Plan Domain Overview

### Domain Entities

```
Plan (1) ───< (Many) PlanMemorizationSession
Plan (1) ───< (Many) PlanReviewTask
AppUser (1) ───< (Many) Plan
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
All plan-related entities (`Plan`, `PlanMemorizationSession`, `PlanReviewTask`) implement soft delete properties:
- `IsDeleted` (`bool`, default: `false`)
- `DeletedAt` (`DateTime?`, UTC)

Queries filter on `!IsDeleted`. Deleting a plan cascades the soft-delete timestamp to all active sessions and review tasks within a single transaction.

---

## 9. Key Feature Workflows

### 1. Plan Management Endpoints

| Endpoint | Method | Auth | Purpose |
|---|---|---|---|
| `/api/plans` | POST | JWT | Creates a new custom plan with sessions & 7 FarReview tasks |
| `/api/plans` | GET | JWT | Returns list of lightweight plan summaries (`GetAllPlansResponse`) |
| `/api/plans/{id}` | GET | JWT | Returns detailed plan graph including sessions and review tasks |
| `/api/plans/{id}` | PUT | JWT | Edits plan metadata and regenerates active sessions & review tasks |
| `/api/plans/{id}` | DELETE | JWT | Cascade soft-deletes plan, sessions, and review tasks |
| `/api/plans/{id}/review-tasks` | GET | JWT | Paginated list of review tasks (`pageNumber`, `pageSize`) |

#### Session Distribution Logic (`CreateMemorizationSessionHandler` & `EditMemorizationSessionsHandler`):
1. `sessionCount = Ceil(resolvedPages.Count / pagesCountPerSession)`
2. `remainder = resolvedPages.Count % pagesCountPerSession`
3. Remainder pages are distributed **1 extra page each to the earliest sessions** (e.g., 10 pages with 3/session → [4, 3, 3]).
4. First session is set to `PlanItemStatus.Available`; subsequent sessions are initialized as `PlanItemStatus.Locked`.

### 2. Profile Endpoints

| Endpoint | Method | Auth | Details |
|---|---|---|---|
| `/api/profile/details` | GET | JWT | Returns user profile, `hasCompletedDashboardOnboarding`, `hasCompletedPlanWizardTour`, and `currentPlanId` |
| `/api/profile/edit` | PUT | JWT | Updates `FullName`, `UserName`, `PhoneNumber`. Validates unique username (ignoring soft-deleted users) and verifies current password |
| `/api/profile/image` | PUT | JWT | Uploads profile image via multipart form (`IFormFile`), stores to `wwwroot/uploads/profile-images/` |
| `/api/profile/onboarding` | PATCH | JWT | Accepts `{ tourKind: "dashboard" | "planWizard" }` to mark onboarding tours completed |
| `/api/profile/current-plan` | PUT | JWT | Sets user's active `currentPlanId` after verifying ownership |

### 3. Quran & Mutashabihat Endpoints

| Endpoint | Method | Auth | Details |
|---|---|---|---|
| `/api/quran/metadata` | GET | Anonymous | Returns full list of Juzs and Surahs metadata |
| `/api/quran/surahs` | GET | JWT | Returns list of all Surahs (Number, ArabicName, TotalAyahs) |
| `/api/quran/surahs/{surahNumber}/ayahs` | GET | JWT | Returns Ayahs in range with individual word tokens (`WordResponse`) |
| `/api/quran/juz/{juzNumber}/surahs` | GET | JWT | Returns Surahs contained in the specified Juz with StartAyah/EndAyah bounds |
| `/api/quran/surahs/{surahNumber}/ayahs/{ayahNumber}/mutashabihat` | GET | Anonymous | Returns all repeated phrase occurrences for a single Ayah |
| `/api/quran/pages/{pageNumber}/mutashabihat` | GET | Anonymous | Returns repeated phrases for all Ayahs on the specified Quran page |

### 4. Recitation Endpoints & Real-Time Hub

| Endpoint / Hub | Protocol | Auth | Details |
|---|---|---|---|
| `/api/recitation/session/start` | POST | JWT | Starts recitation session for given Surah and Ayah range |
| `/api/recitation/session/end/{sessionId}` | DELETE | JWT | Ends recitation session and cleans up memory store |
| `/hubs/recitation` | SignalR | JWT (`?access_token=`) | Real-time WebSocket audio streaming and evaluation events |

---

## 10. Business Rules and Domain Rules

All rules below are **enforced in code**:

| Rule | Enforcement Location | Status |
|---|---|---|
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
| Weekly review task regeneration runs in batches of 100 plans | `GenerateWeeklyTasksOrchestrator` | Enforced |
| Weekly job target filter: `!IsDeleted && NextGenerationDate < tomorrow && Status == Active && User.EmailConfirmed` | `GenerateWeeklyTasksOrchestrator` | Enforced |

---

## 11. API Contracts Frontend Depends On

### A) Plan Management Contracts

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

#### Response Envelopes
```typescript
interface EndpointResponse<T> {
  data: T;
  isSuccess: boolean;
  message: string;
  errorCode: number;    // ErrorCode enum (0 = None, 400 = BadRequest, 404 = NotFound, etc.)
}

interface CreatePlanResponse {
  planId: string;
  sessionCount: number;
  reviewTaskCount: number;
  memorizationSessionDays: number[];
}

interface DeletePlanResponse {
  planId: string;
  deletedSessionsCount: number;
  deletedReviewTasksCount: number;
}

interface PagedResponse<T> {
  items: T[];
  pageNumber: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}
```

### B) Profile Contracts

#### GET `/api/profile/details` (Response Data)
```typescript
interface ViewProfileResponse {
  fullName: string;
  userName: string;
  email: string;
  phoneNumber: string | null;
  joinedAt: string;
  profileImageUrl: string | null;
  hasCompletedDashboardOnboarding: boolean;
  hasCompletedPlanWizardTour: boolean;
  currentPlanId: string | null;
}
```

#### PATCH `/api/profile/onboarding` (Request Body)
```typescript
interface CompleteOnboardingCommand {
  tourKind: "dashboard" | "planWizard";
}
```

#### PUT `/api/profile/current-plan` (Request Body)
```typescript
interface SetCurrentPlanCommand {
  planId: string;
}
```

### C) Recitation Contracts & SignalR Events

#### POST `/api/recitation/session/start`
```typescript
interface StartSessionCommand {
  surahNumber: number;
  startAyah: number;
  endAyah: number;
}

interface StartSessionResponse {
  sessionId: string;
  startedAt: string;
}
```

#### SignalR Hub Methods (`/hubs/recitation`)
- `StartStreaming(sessionId: string): Promise<void>`
- `SendAudioChunk(samples: number[]): Promise<void>` *(Float32 array)*
- `SendAudioChunkBase64(base64Pcm: string): Promise<void>`
- `StopStreaming(): Promise<void>`

#### SignalR Hub Events (Broadcasted to Client)
- `VadEvent` → `{ isSpeech: boolean, prob: number }`
- `ProvisionalEvaluationResult` → `WordEvaluationItem[]`
- `PartialTranscript` → `{ text: string, words: any[] }`
- `StableTranscript` → `{ text: string, words: any[] }`
- `WordEvaluationResult` → `WordEvaluationItem[]` (`wordIndex`, `status`, `spokenWord`, `expectedWord`)
- `FinalTranscript` → `{ text: string }`
- `UtteranceComplete` → `{ text: string }`
- `AsrError` → `string`
- `AsrSessionEnd` → `void`

---

## 12. Current Mismatches / Risks / Technical Debt

### ✅ RESOLVED ITEMS
- **`GetAllPlans` and `GetPlanDetails`:** Fully implemented under `Features/PlanManagement/Plan/`.
- **Plan Soft-Deletion (`DELETE /api/plans/{id}`):** Implemented with transactional cascade soft-delete.
- **Plan Editing (`PUT /api/plans/{id}`):** Fully implemented with metadata updates and active task/session recreation.
- **Paginated Review Tasks (`GET /api/plans/{id}/review-tasks`):** Implemented with `PagedResponse`.
- **Onboarding and Active Plan Flags:** Added to `AppUser`, exposed on profile details, with dedicated endpoints.
- **Weekly Task Batching:** Hangfire job processes plans in batches of 100 with transactional commits.

### ⚠️ Active Technical Debt and Architectural Caveats

1. **`CloseHandler` (`NearReview`) is not hooked into Plan Creation/Edit Orchestrators:**
   - `CloseHandler` exists and generates 7 `NearReview` tasks, but neither `CreatePlanOrchestrator` nor `EditPlanOrchestrator` invokes `CloseCommand`. Currently, plan creation generates only `FarReview` tasks.
2. **Session Count is Page-Driven, Not Days-Driven:**
   - `sessionCount` is calculated purely from `Ceil(resolvedPages / pagesCountPerSession)`. The `MemorizationSessionDays` list is stored for reference, but individual sessions do not have a dedicated `DayOfWeek` or `ScheduledDate` column in the database. The frontend derives session-to-day mappings.
3. **Review Task Count is Hardcoded to 7:**
   - FarReview creates 7 tasks regardless of the number of selected revision days.
4. **External Python ASR Dependency:**
   - Recitation real-time audio evaluation requires an active WebSocket server running the Python ASR service at `RecitationAsr:BaseUrl`. If the service is unreachable, starting an ASR session returns `503 Service Unavailable` or logs an error.
5. **CORS Policy Hardcoded for Local Development:**
   - `FrontendPolicy` allows `http://localhost:4200` with credentials. Must be updated to support environment-specific domain origins before production deployment.
6. **Plaintext Connection String in `appsettings.json`:**
   - Database credentials in `MonsterConnection` should be migrated to environment variables or secret managers in production.
7. **Hangfire Dashboard Open in Development:**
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
4. If the feature involves multi-step transactional persistence across slices, create a dedicated `Orchestrator` class and register it as `Scoped` in `Program.cs`.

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
| Quran Metadata Serving | 🟢 Implemented | GET `/api/quran/metadata` (anonymous) |
| Quran Surahs & Ayahs API | 🟢 Implemented | GET `/api/quran/surahs`, Ayahs with words, Juz-to-Surahs |
| Quran Mutashabihat Queries | 🟢 Implemented | Ayah-level and Page-level repeated phrase lookup |
| Create Custom Plan | 🟢 Implemented | POST `/api/plans` (orchestrated, transactional) |
| List User Plans | 🟢 Implemented | GET `/api/plans` (lightweight summary cards) |
| View Plan Details | 🟢 Implemented | GET `/api/plans/{id}` (full graph with sessions & tasks) |
| Edit Custom Plan | 🟢 Implemented | PUT `/api/plans/{id}` (orchestrated metadata & session/task regeneration) |
| Soft Delete Plan | 🟢 Implemented | DELETE `/api/plans/{id}` (transactional cascade soft delete) |
| Paginated Review Tasks | 🟢 Implemented | GET `/api/plans/{id}/review-tasks` (PagedResponse) |
| Distant Review Tasks (FarReview) | 🟢 Implemented | 7 tasks created per weekly cycle |
| Close Review Tasks (NearReview) | 🟡 Partial | `CloseHandler` implemented; not yet invoked in main plan creation flow |
| Recitation Real-Time Streaming | 🟢 Implemented | SignalR hub `/hubs/recitation` connected to Python ASR service |
| Recitation Word Evaluation | 🟢 Implemented | `WordComparisonEngine` + `ArabicNormalizer` live event streaming |
| Hangfire Weekly Task Job | 🟢 Implemented | Daily at midnight Egypt time, processes 100 plans per batch |
| Refresh Token Cleanup Service | 🟢 Implemented | Runs every 24h as `IHostedService` |
| Production CORS Configuration | 🟡 Needs Work | Hardcoded to `http://localhost:4200` |
| Connection String Secrets | 🟡 Needs Work | Plaintext credentials in `appsettings.json` |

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
├── Features/PlanManagement/Plan/               → Plan CRUD feature slices
├── Features/Profile/                           → Profile, avatar upload, onboarding, active plan slices
├── Features/Quran/Mutashabihat/                → Mutashabihat query service and endpoints
└── Features/Recitation/Hubs/RecitationHub.cs   → SignalR real-time recitation streaming hub
```

### Critical Feature Slices to Inspect First
```
Features/PlanManagement/Plan/CreatePlan/          → Custom plan creation orchestrator & handler
Features/PlanManagement/Plan/EditPlan/            → Plan edit orchestrator & handler
Features/PlanManagement/Plan/DeletePlan/          → Soft-delete orchestrator & handler
Features/PlanManagement/Plan/GetPlanDetails/       → Plan details query orchestrator
Features/PlanManagement/PlanReviewTask/GetByPlanId/→ Paginated review tasks endpoint
Features/Profile/                                 → View, Edit, Avatar upload, Onboarding, CurrentPlan
Features/Quran/Mutashabihat/Shared/               → MutashabihatQueryService & DTOs
Features/Recitation/Services/                     → RecitationStreamingService & WordComparisonEngine
Features/Authentication/Login/                    → Authentication & JWT issuance reference
```

### Important DbContexts Reference
| Context | DB Provider | Primary Purpose |
|---|---|---|
| `AppDbContext` | SQL Server | Users, RefreshTokens, Plans, MemorizationSessions, ReviewTasks |
| `QuranDbContext` | SQLite (`quran-metadata.sqlite`) | Read-only Quran metadata (Surahs, Juzs, Verses, Words) |
| `MutashabihatDbContext` | SQLite (`mutashabihat.sqlite`) | Mutashabihat phrases, occurrences, and page links |

### Common Pitfalls to Avoid
1. **Never run EF migrations against `QuranDbContext`:** It maps to a pre-built static SQLite file.
2. **Always include ValueComparers for JSON-backed list properties:** Modifying `List<int>` or `List<Day>` requires EF to detect changes via `SetValueComparer`.
3. **Register non-MediatR orchestrators in DI:** MediatR handlers are auto-discovered, but Orchestrators require explicit `builder.Services.AddScoped<TOrchestrator>()` in `Program.cs`.
4. **SignalR JWT Authentication:** Browser WebSockets cannot send standard HTTP auth headers; authentication relies on `?access_token=` query parameter handling configured in `Program.cs`.
5. **Namespace Ambiguity in Plan Slices:** In `Features/PlanManagement/Plan/` subfolders, instantiate domain entities using the fully qualified name `new Hafizun.Domain.Entities.Plan` to avoid collision with the `Plan` namespace.
