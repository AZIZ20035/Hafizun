# AI_CONTEXT_BACKEND.md — Hafizun Backend Reference

> **Purpose:** Primary AI-readable reference for the Hafizun backend. Read this before starting any backend task. Do not rewrite from assumptions — use the codebase as truth.
>
> **Last inspected:** 2026-07-26 | **Runtime:** .NET 10 / ASP.NET Core Minimal APIs

---

## 1. Backend Overview

Hafizun is an Arabic Quran memorization-planning app. The backend is a RESTful API that:

- Authenticates users (email/password + Google OAuth)
- Provides Quran metadata (Surahs, Juz) to the frontend wizard
- Creates and persists custom memorization plans with sessions and review tasks
- Runs a nightly Hangfire job to generate weekly review tasks per active plan

**Frontend:** Angular SPA on `http://localhost:4200`. Backend CORS is locked to that origin.

**Major domains:**

| Domain | Status |
|---|---|
| Authentication (register, login, refresh, logout, forgot/reset password, email confirm) | Implemented |
| Google OAuth (login + register flow) | Implemented |
| Quran metadata serving | Implemented |
| Plan creation (custom plan with sessions + review tasks under PlanManagement/Plan) | Implemented |
| Get all plans / get plan details (read endpoints under PlanManagement/Plan) | Implemented |
| Weekly review task regeneration (Hangfire) | Implemented |

---

## 2. Tech Stack and Runtime Foundations

| Concern | Implementation |
|---|---|
| Runtime | .NET 10 (`net10.0`) |
| API style | ASP.NET Core **Minimal APIs** — no controllers |
| ORM | **Entity Framework Core 10** |
| Primary DB | **SQL Server** (`MonsterConnection` in `appsettings.json`) |
| Quran metadata DB | **SQLite** (`quran-metadata.sqlite`, bundled in `Persistence/`) |
| Identity | `Microsoft.AspNetCore.Identity` → `IdentityDbContext<AppUser>` |
| JWT | `Microsoft.AspNetCore.Authentication.JwtBearer` — HS256, 15-min access tokens |
| Refresh tokens | Custom table (`RefreshTokens`), SHA-256 hashed, cleaned up by `RefreshTokenCleanupService` (runs every 24 h) |
| Google OAuth | `Microsoft.AspNetCore.Authentication.Google` — credentials from env vars |
| CQRS / Messaging | **MediatR 11** |
| Validation | **FluentValidation 12** — validators registered from assembly scan |
| Background jobs | **Hangfire 1.8** with SQL Server storage |
| Email | SMTP via `SmtpEmailService` (Gmail) |
| Rate limiting | Fixed-window policy (`ForgotPasswordPolicy`): 5 req / 15 min per IP |
| Caching | `IMemoryCache` (used for OTP storage) |
| Swagger / OpenAPI | `Microsoft.AspNetCore.OpenApi` + Swashbuckle — dev only |
| Configuration | `appsettings.json` + `appsettings.Local.json` (optional override) + env vars for secrets |

**Key env vars required at startup:**
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`
- `Jwt__Key` (JWT signing key)

---

## 3. Architecture Style

**Vertical Slice Architecture** — features are self-contained slices under `Features/`. No shared service layer. No repositories.

**CQRS via MediatR:** Writes use `Command` / `IRequestHandler`. Plan creation uses a three-step orchestration (plan → review tasks → sessions).

**Endpoint registration:** All endpoints implement `IEndpoint` (`Common/Contracts/IEndpoint.cs`). `AddEndpoints(assembly)` scans and registers them as transient. `MapEndpoints()` iterates and calls `MapEndpoint(IEndpointRouteBuilder)` on each.

**Validator registration:** `AddValidatorsFromAssemblyContaining<Program>()` — FluentValidation scans the entire assembly. No per-feature wiring needed.

**How a feature slice looks:**

```
Features/
  PlanManagement/
    Plan/
      CreatePlan/
        CreatePlanRequest.cs       ← HTTP body DTO
        CreatePlanCommand.cs       ← MediatR command + PageRangeInput + CreatePlanResult
        CreatePlanValidator.cs     ← AbstractValidator<CreatePlanCommand>
        CreatePlanHandler.cs       ← IRequestHandler<CreatePlanCommand, CreatePlanResult>
        CreatePlanOrchestrator.cs  ← 3-step orchestrator (not MediatR handler)
        CreatePlanEndpoint.cs      ← IEndpoint, maps POST /api/plans
        CreatePlanResponse.cs      ← HTTP response DTO
```

Auth features follow a simpler pattern: `Command → Handler → Endpoint` (no orchestrator).

---

## 4. Project Structure

```
src/Hafizun/Hafizun/
├── Program.cs                     ← DI, middleware, auth, CORS, Hangfire, endpoint registration
├── appsettings.json               ← Connection strings, Email, JWT config
├── Common/
│   ├── Constants/Routes/          ← Partial ApiRoutes static class (one .cs per feature)
│   ├── Contracts/                 ← IEndpoint, IJwtService, IEmailService, ICurrentUser, etc.
│   ├── Enums/                     ← ErrorCode (with HTTP code values)
│   ├── Extensions/                ← EndpointExtensions, HangfireExtensions
│   ├── Middleware/                ← ExceptionHandlingMiddleware (500 → ProblemDetails)
│   ├── Models/                    ← EndpointResponse<T>, RequestResult<T>
│   ├── Options/                   ← JwtOptions, EmailSettings
│   ├── Services/                  ← JwtService, RefreshTokenService, EmailServices, OtpService,
│   │                                  CurrentUser, TokenHasherService, RefreshTokenCleanupService
│   └── Validation/                ← PasswordValidationExtensions (StrongPassword<T> extension)
├── Domain/
│   ├── Entities/                  ← AppUser, RefreshToken, Plan, PlanMemorizationSession,
│   │                                  PlanReviewTask, Juz, Surah
│   └── Enums/                     ← Day, PlanStatus, PlanItemStatus, ReviewType
├── Features/
│   ├── Authentication/            ← Register, Login, Logout, Refresh, ConfirmEmail,
│   │                                  ResendConfirmationEmail, ForgotPassword, ResetPassword
│   ├── OAuth/Google/              ← GoogleLogin, GoogleLoginCallback, GoogleRegister,
│   │                                  GoogleRegisterCallback, Exchange
│   ├── Profile/                   ← ViewProfile, EditProfile, ChangeProfilePhoto endpoints
│   ├── Quran/GetMetadata/         ← GetMetadataEndpoint (anonymous GET /api/quran/metadata)
│   ├── PlanManagement/
│   │   ├── Plan/
│   │   │   ├── CreatePlan/        ← Full slice (7 files) — POST /api/plans
│   │   │   ├── GetAllPlans/       ← Full slice (4 files) — GET /api/plans
│   │   │   ├── GetPlanDetails/    ← Full slice (6 files) — GET /api/plans/{id}
│   │   │   └── DeletePlan/        ← Full slice (6 files) — DELETE /api/plans/{id}
│   │   ├── PlanMemorizationSession/Commands/ ← CreateMemorizationSessionCommand/Handler
│   │   ├── PlanMemorizationSession/GetByPlanId/ ← GetPlanMemorizationSessionsQuery/Handler/Response
│   │   ├── PlanMemorizationSession/Delete/    ← DeleteMemorizationSessionsCommand/Handler
│   │   ├── PlanReviewTask/Distant/ ← CreateReviewTaskCommand/Handler,
│   │   │                           GenerateWeeklyTasksOrchestrator, WeeklyTasksJob
│   │   │   └── Delete/             ← DeleteReviewTasksCommand/Handler
│   │   └── PlanReviewTask/GetByPlanId/ ← GetPlanReviewTasksQuery/Handler/Response
│   └── CheckHealth/               ← (health check endpoint)
├── Persistence/
│   ├── AppDbContext.cs            ← IdentityDbContext<AppUser> + RefreshTokens, Plans, Sessions, ReviewTasks
│   ├── QuranDbContext.cs          ← Surahs, Juzs from SQLite
│   ├── quran-metadata.sqlite      ← Bundled read-only Quran DB (28 KB)
│   └── Configurations/            ← PlanConfiguration, PlanMemorizationSessionConfiguration,
│                                      PlanReviewTaskConfiguration, RefreshTokenConfiguration
└── Migrations/                    ← AppDbContext migrations only (7 migrations, last: 2026-07-22)
```

**QuranDbContext has NO migrations** — it maps to the bundled SQLite file. Do not run `Add-Migration` for it.

---

## 5. Request Lifecycle Pattern

### Standard (non-orchestrated) endpoint:

```
HTTP POST /api/login
  → LoginEndpoint.MapEndpoint()
      → deserializes LoginCommand from body
      → calls LoginHandler.Handle(command)
          → business logic + Identity + JWT
          → returns RequestResult<LoginResponse>
      → wraps in EndpointResponse<LoginResponse>.Success/Failure
      → Results.Ok(...) or Results.BadRequest(...)
```

### Orchestrated endpoint (CreatePlan):

```
HTTP POST /api/plans  [RequireAuthorization — JWT Bearer]
  → CreatePlanEndpoint.MapEndpoint()
      → reads userId from ClaimTypes.NameIdentifier
      → builds CreatePlanCommand from CreatePlanRequest
      → runs CreatePlanValidator via IValidator<CreatePlanCommand>
      → if invalid → Results.BadRequest(EndpointResponse<string>.Failure(...))
      → calls CreatePlanOrchestrator.OrchestrateAsync(command)
          → BEGIN TRANSACTION (AppDbContext)
          → mediator.Send(CreatePlanCommand) → CreatePlanHandler
              → resolves memorization pages (QuranDbContext)
              → resolves review pages (QuranDbContext)
              → persists Plan entity (AppDbContext.SaveChanges)
              → returns CreatePlanResult
          → mediator.Send(CreateReviewTaskCommand) → CreateReviewTaskHandler
              → creates 7 FarReview tasks, persists to context (no SaveChanges yet)
          → mediator.Send(CreateMemorizationSessionCommand) → CreateMemorizationSessionHandler
              → chunks pages into sessions, persists to context (no SaveChanges yet)
          → AppDbContext.SaveChangesAsync()  ← single flush for review tasks + sessions
          → COMMIT
          → returns CreatePlanResponse
      → Results.Ok(EndpointResponse<CreatePlanResponse>.Success(...))
```

**Important save-changes pattern:** `CreatePlanHandler` calls `SaveChangesAsync` early (to get `plan.Id`). The orchestrator calls `SaveChangesAsync` again at the end for sessions + review tasks. Both are inside the same transaction.

### Response envelope:

```csharp
// Success
EndpointResponse<T>(Data: T, IsSuccess: true, message: "...", ErrorCode: ErrorCode.None)

// Failure
EndpointResponse<T>(Data: T, IsSuccess: false, message: "...", ErrorCode: ErrorCode.BadRequest)
```

`RequestResult<T>` is the internal handler return type (same shape). `EndpointResponse<T>` is the HTTP-facing envelope.

### Middleware pipeline order (Program.cs):

1. `ExceptionHandlingMiddleware` (catches unhandled → 500 ProblemDetails)
2. `UseHttpsRedirection`
3. `UseCors("FrontendPolicy")`
4. `UseRateLimiter`
5. `UseAuthentication`
6. `UseAuthorization`

---

## 6. Persistence and Data Sources

### AppDbContext (`SQL Server — MonsterConnection`)

Extends `IdentityDbContext<AppUser>`. Owns all user and plan data.

| DbSet | Entity | Notes |
|---|---|---|
| `RefreshTokens` | `RefreshToken` | Hashed tokens, revocation + expiry |
| `Plans` | `Plan` | JSON-backed list columns (see below) |
| `PlanMemorizationSessions` | `PlanMemorizationSession` | JSON-backed `Pages` list |
| `PlanReviewTasks` | `PlanReviewTask` | JSON-backed `Pages` list |
| _(Identity tables)_ | AppUser, IdentityRole, etc. | Standard Identity schema |

**JSON-backed columns (EF value converters + value comparers):**

All `List<int>` and `List<Day>` properties on `Plan`, `PlanMemorizationSession`, and `PlanReviewTask` are serialized as JSON strings in SQL Server using manual `HasConversion` in the `IEntityTypeConfiguration` classes. EF does NOT use the native JSON column feature.

**Key indexes:**
- `Plan.UserId` (for user plan lookups)
- `Plan.NextGenerationDate` (for Hangfire weekly job query)
- `(PlanId, OrderIndex)` UNIQUE on both `PlanMemorizationSessions` and `PlanReviewTasks`

**Cascade deletes:** Deleting a `Plan` cascades to its `PlanMemorizationSessions` and `PlanReviewTasks`. Deleting an `AppUser` cascades to their `Plans`.

**Migrations:** Owned by `AppDbContext`. All 7 migrations in `Migrations/`. No migration tooling for `QuranDbContext`.

### QuranDbContext (`SQLite — QuranConnection`)

Read-only. Maps to `Persistence/quran-metadata.sqlite` (bundled file, 28 KB).

| DbSet | Entity | Table | Purpose |
|---|---|---|---|
| `Juzs` | `Juz` | `juz` | 30 Juz with start/end page and verse mapping |
| `Surahs` | `Surah` | `surah` | 114 Surahs with start/end page |

Used **only** in `CreatePlanHandler.ResolvePages()` to convert Surah IDs and Juz numbers into concrete page ranges.

**Connection string:** `Data Source=Persistence\quran-metadata.sqlite` — relative path, works correctly when CWD is the project output directory.

---

## 7. Authentication and Authorization

### Identity

`AddIdentity<AppUser, IdentityRole>` backed by `AppDbContext`. Password policy enforced at Identity level:

- Min length 8, requires uppercase, lowercase, digit, non-alphanumeric
- Email must be unique and confirmed before login is allowed (`RequireConfirmedEmail = true`)
- Account lockout: 5 failed attempts → 5-minute lockout

### JWT

- Algorithm: HS256
- Claims in token: `ClaimTypes.NameIdentifier` (userId), `ClaimTypes.Name` (username), `ClaimTypes.Email`, `"FullName"`
- Access token lifetime: **15 minutes** (configured in `appsettings.json`)
- Signing key: from `Jwt__Key` env var (loaded in `JwtOptions`)
- `ClockSkew = TimeSpan.Zero` — no tolerance on expiry

### Refresh Tokens

- Generated as 64 random bytes → Base64 string
- Stored **hashed** (SHA-256) via `TokenHasherService`
- Cleanup: `RefreshTokenCleanupService` (hosted service) deletes expired or revoked tokens every 24 hours

### Google OAuth

Credentials required as env vars: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. Callback: `/signin-google`.

Flow is split across multiple endpoints in `Features/OAuth/Google/`:  GoogleLogin → GoogleLoginCallback (challenge) and GoogleRegister → GoogleRegisterCallback, plus an Exchange endpoint. Full detail inspection not done — treat as implemented but verify before modifying.

### Authorization on endpoints

Protected endpoints use:
```csharp
.RequireAuthorization(new AuthorizeAttribute { AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme })
```

Public endpoints call `.AllowAnonymous()` explicitly (e.g., `GET /api/quran/metadata`, auth endpoints).

**User ID extraction in endpoints:** `user.FindFirstValue(ClaimTypes.NameIdentifier)` directly from `ClaimsPrincipal` — not via `ICurrentUser`. If `null`, returns `Results.Unauthorized()` before handler call.

`ICurrentUser` service exists (`Common/Services/CurrentUser.cs`) and is registered — it reads from `IHttpContextAccessor` — but the `CreatePlanEndpoint` does not use it (extracts claims inline). Inconsistency: some handlers may use `ICurrentUser`, others extract inline.

---

## 8. Plan Domain Overview

### Entities

#### `Plan`
```
Id                      Guid PK
UserId                  string FK → AppUser (cascade delete)
PlanName                string (max 200)
MemorizationSessionDays List<Day> (JSON column)
PagesCountPerSession    int
MemorizationSurahIds    List<int> (JSON) — original input, preserved
MemorizationJuzNumbers  List<int> (JSON) — original input, preserved
MemorizationPageNumbers List<int> (JSON) — resolved page list (from surahs + juzs + ranges)
ReviewSurahIds          List<int> (JSON) — original input, preserved
ReviewJuzNumbers        List<int> (JSON) — original input, preserved
ReviewPageNumbers       List<int> (JSON) — resolved review page list
Status                  PlanStatus (stored as string)
IsDeleted               bool (default: false)
DeletedAt               DateTime? (UTC, null if not deleted)
CreatedAt               DateTime UTC
NextGenerationDate      DateTime UTC (CreatedAt + 7 days initially; +7 days per weekly cycle)
UpdatedAt               DateTime UTC
--- Navigation ---
User                    AppUser
MemorizationSessions    ICollection<PlanMemorizationSession>
ReviewTasks             ICollection<PlanReviewTask>
```

#### `PlanMemorizationSession`
```
Id          Guid PK
PlanId      Guid FK → Plan (cascade delete)
OrderIndex  int (unique per plan — enforced by unique index)
Pages       List<int> (JSON) — page numbers in this session
Status      PlanItemStatus (stored as string; default: Locked)
IsDeleted   bool (default: false)
DeletedAt   DateTime? (UTC)
CompletedAt DateTime? (null until user marks complete)
--- Navigation ---
Plan        Plan
```

#### `PlanReviewTask`
```
Id          Guid PK
PlanId      Guid FK → Plan (cascade delete)
ReviewType  ReviewType (stored as string; currently always FarReview)
OrderIndex  int (unique per plan)
Pages       List<int> (JSON)
Status      PlanItemStatus (default: Locked)
IsDeleted   bool (default: false)
DeletedAt   DateTime? (UTC)
CompletedAt DateTime?
AvailableAt DateTime? (set to CreatedAt + i days, i = task index 0–6)
ExpireAt    DateTime? (set to CreatedAt + 7 days)
CreatedAt   DateTime
Result      double? (review score — not populated at creation)
--- Navigation ---
Plan        Plan
```

### Enums

```csharp
enum Day            { Saturday, Sunday, Monday, Tuesday, Wednesday, Thursday, Friday }
enum PlanStatus     { Draft, Active, Completed, Cancelled }
enum PlanItemStatus { Locked, Available, Completed }
enum ReviewType     { NearReview, FarReview }
```

**Note:** `NearReview` is defined but **never used** in the current code. All review tasks are created as `FarReview`.

### Notable Design Decisions

- **Feature & Namespace Architecture (`PlanManagement`):** The plan domain is organized under `Hafizun.Features.PlanManagement`. Core HTTP-facing plan slices (`CreatePlan`, `GetAllPlans`, `GetPlanDetails`) live under the `Plan/` subfolder (`Hafizun.Features.PlanManagement.Plan.*`), while cross-cutting supporting domains (`PlanMemorizationSession` and `PlanReviewTask`) reside directly under `PlanManagement/` as internal supporting orchestration and Hangfire jobs. Inside `CreatePlanHandler`, `Plan` domain entity instantiation is fully qualified (`new Hafizun.Domain.Entities.Plan`) to avoid namespace conflict with the `Plan` subfolder name.
- `Plan.MemorizationPageNumbers` stores the **resolved** page list (after expanding Surah/Juz inputs). The original `SurahIds` and `JuzNumbers` are also stored separately as audit data.
- `Plan.ReviewPageNumbers` is used both at creation time (passed to `CreateReviewTaskHandler`) and at Hangfire job time (`GenerateWeeklyTasksOrchestrator` reads `plan.ReviewPageNumbers` to regenerate tasks).
- There is **no `PlanSelection` entity** in the codebase — a prior design concept, not implemented.
- There is **no `PageRange` entity** — page ranges are input-only (resolved at creation, not stored as ranges).

---

## 9. Create Custom Plan Feature (End-to-End)

### Route

```
POST /api/plans
Authorization: Bearer <access_token>
Tag: Plans
```

Defined in: `Common/Constants/Routes/ApiRoutes.Plans.cs`
```csharp
public const string Base   = "/api/plans";
public const string Create = Base;
```

### Request Body � `CreatePlanRequest`

```json
{
  "planName": "string",                         // required, max 200
  "memorizationSessionDays": [0, 2, 4],         // Day enum values (int), at least 1
  "pagesCountPerSession": 2,                    // > 0
  "memorizationSurahIds": [1, 2],               // 1�114, optional
  "memorizationJuzNumbers": [1],                // 1�30, optional
  "memorizationPageRanges": [                   // optional
    { "fromPage": 1, "toPage": 10 }
  ],
  "reviewSurahIds": [36],                       // 1�114, optional
  "reviewJuzNumbers": [],                       // 1�30, optional
  "reviewPageRanges": []                        // optional
}
```

`Day` enum integer mapping: Saturday=0, Sunday=1, Monday=2, Tuesday=3, Wednesday=4, Thursday=5, Friday=6

**At least one of** the six content lists (3 memorization + 3 review) **must be non-empty** � enforced by validator.

### Validator � `CreatePlanValidator : AbstractValidator<CreatePlanCommand>`

| Rule | Behavior |
|---|---|
| `PlanName` | NotEmpty, MaxLength 200 |
| `PagesCountPerSession` | GreaterThan(0) |
| `MemorizationSessionDays` | NotEmpty, all values must be defined `Day` enum members |
| At least one content source | Must have =1 item in any of the 6 lists |
| `MemorizationPageRanges[*].FromPage` | GreaterThan(0) |
| `MemorizationPageRanges[*].ToPage` | = FromPage, = 604 |
| `ReviewPageRanges` | Same rules as memorization page ranges |
| `MemorizationSurahIds[*]` | InclusiveBetween(1, 114) |
| `ReviewSurahIds[*]` | InclusiveBetween(1, 114) |
| `MemorizationJuzNumbers[*]` | InclusiveBetween(1, 30) |
| `ReviewJuzNumbers[*]` | InclusiveBetween(1, 30) |

All error messages are in **Arabic**.

### Handler � `CreatePlanHandler : IRequestHandler<CreatePlanCommand, CreatePlanResult>`

**Step-by-step creation flow:**

1. Call `ResolvePages(memorizationSurahIds, memorizationJuzNumbers, memorizationPageRanges)`:
   - Query `QuranDbContext.Surahs` WHERE Id IN surahIds ? expand StartPage..EndPage into `HashSet<int>`
   - Query `QuranDbContext.Juzs` WHERE JuzNumber IN juzNumbers ? expand StartPage..EndPage
   - Iterate each `PageRangeInput` ? add FromPage..ToPage
   - Return `pages.OrderBy(p => p).ToList()` (deduplicated, sorted)
2. Repeat step 1 for review inputs ? `reviewPages`
3. Build `Plan` entity with `Id = Guid.NewGuid()`, `Status = Active`, `CreatedAt = UtcNow`, `NextGenerationDate = CreatedAt + 7 days`
4. `_context.Plans.Add(plan)` ? `await _context.SaveChangesAsync()` ? **saves Plan immediately to get Plan.Id**
5. Return `CreatePlanResult { PlanId, ResolvedMemorizationPages, ResolvedReviewPages, PagesPerSession, MemorizationSessionDays }`

### Orchestrator � `CreatePlanOrchestrator`

Wraps all three MediatR sends in a single DB transaction:

```
BeginTransaction
  mediator.Send(CreatePlanCommand)   ? CreatePlanHandler   ? saves Plan
  mediator.Send(CreateReviewTaskCommand)  ? CreateReviewTaskHandler  ? stages ReviewTasks
  mediator.Send(CreateMemorizationSessionCommand) ? CreateMemorizationSessionHandler ? stages Sessions
  context.SaveChangesAsync()   ? flushes ReviewTasks + Sessions
Commit  (or Rollback on exception)
```

### Session Distribution � `CreateMemorizationSessionHandler`

```
totalPages    = resolvedMemorizationPages.Count
sessionCount  = Ceil(totalPages / pagesPerSession)
remainder     = totalPages % pagesPerSession

For i in 0..sessionCount-1:
  sessionPageCount = (remainder > 0 && i < remainder) ? pagesPerSession + 1 : pagesPerSession
  sessionPageCount = Min(sessionPageCount, totalPages - pageIndex)   // clamp
  session.Pages = pages[pageIndex .. pageIndex + sessionPageCount]
  session.OrderIndex = maxExistingOrderIndex + i + 1
  session.Status = Locked
```

**Remainder pages go to the EARLIEST sessions** (one extra page each). Example: 10 pages, 3 per session ? sessions: [4,3,3].

`OrderIndex` starts from `MAX(existing OrderIndex for planId) + 1` to support future append scenarios.

### Review Task Distribution � `CreateReviewTaskHandler`

**Always creates exactly 7 FarReview tasks.** Divides review pages evenly:

```
taskCount    = 7  (hardcoded)
pagesPerTask = totalPages / taskCount
remainder    = totalPages % taskCount

For i in 0..6:
  taskPageCount = pagesPerTask + (i < remainder ? 1 : 0)
  task.ReviewType = FarReview
  task.AvailableAt = creationTime + i days   (day 0 available immediately)
  task.ExpireAt    = creationTime + 7 days
  task.Status = Locked
  task.OrderIndex = maxExistingOrderIndex + i + 1
```

If `resolvedReviewPages.Count == 0`, returns empty list immediately (no tasks created).

### Response � `CreatePlanResponse`

```json
{
  "planId": "guid",
  "sessionCount": 5,
  "reviewTaskCount": 7,
  "memorizationSessionDays": [0, 2, 4]
}
```

Wrapped in `EndpointResponse<CreatePlanResponse>`:
```json
{
  "data": { ... },
  "isSuccess": true,
  "message": "?? ????? ????? ?????.",
  "errorCode": 0
}
```

---

## 10. Business Rules and Domain Rules

All rules below are **actually enforced in code** unless noted.

| Rule | Enforcement Location | Status |
|---|---|---|
| PlanName required, max 200 chars | `CreatePlanValidator` | Enforced |
| PagesCountPerSession > 0 | `CreatePlanValidator` | Enforced |
| At least one memorization day required | `CreatePlanValidator` | Enforced |
| All selected days must be valid `Day` enum | `CreatePlanValidator` | Enforced |
| At least one content source (any of 6 lists) | `CreatePlanValidator` | Enforced |
| Surah IDs: 1�114 | `CreatePlanValidator` | Enforced |
| Juz numbers: 1�30 | `CreatePlanValidator` | Enforced |
| Page numbers: > 0 and = 604 (Quran page count) | `CreatePlanValidator` | Enforced |
| Page range: ToPage = FromPage | `CreatePlanValidator` | Enforced |
| Resolved pages are deduplicated and sorted ascending | `CreatePlanHandler.ResolvePages()` | Enforced |
| Sessions created with earliest sessions receiving remainder pages | `CreateMemorizationSessionHandler` | Enforced |
| Exactly 7 review tasks per plan cycle | `CreateReviewTaskHandler` | Enforced |
| All review tasks are `FarReview` type | `CreateReviewTaskHandler` | Enforced |
| `NearReview` tasks: NOT implemented | N/A | Not implemented |
| Email confirmation required before login | Identity config (`RequireConfirmedEmail = true`) | Enforced |
| Account locked after 5 failed logins for 5 minutes | Identity config | Enforced |
| Password: min 8 chars, upper, lower, digit, special | `PasswordValidationExtensions.StrongPassword<T>()` | Enforced in Register/ResetPassword |
| JWT access tokens expire after 15 minutes | `JwtOptions.AccessTokenLifetimeInMinutes = 15` | Enforced |
| Refresh tokens are stored hashed | `TokenHasherService` (SHA-256) | Enforced |
| User must be authenticated (JWT Bearer) to create a plan | `.RequireAuthorization(...)` on endpoint | Enforced |
| Weekly review tasks regenerated for plans where `NextGenerationDate < tomorrow AND Status == Active AND user.EmailConfirmed` | `GenerateWeeklyTasksOrchestrator` | Enforced |
| Weekly job runs daily at midnight Egypt Standard Time | `HangfireExtensions.RegisterHangfireJobs()` | Enforced |
| Forgot-password: max 5 requests per 15 min per IP | `ForgotPasswordPolicy` rate limiter | Enforced |
| CORS: only `http://localhost:4200` allowed | `FrontendPolicy` | Enforced (CHANGE before production) |

---

## 11. API Contracts Frontend Depends On

### POST /api/plans (Create Plan)

**Request:**
```typescript
interface CreatePlanRequest {
  planName: string;
  memorizationSessionDays: number[];    // Day enum ints: Sat=0..Fri=6
  pagesCountPerSession: number;
  memorizationSurahIds: number[];
  memorizationJuzNumbers: number[];
  memorizationPageRanges: { fromPage: number; toPage: number }[];
  reviewSurahIds: number[];
  reviewJuzNumbers: number[];
  reviewPageRanges: { fromPage: number; toPage: number }[];
}
```

**Response (200 OK):**
```typescript
interface EndpointResponse<T> {
  data: T;
  isSuccess: boolean;
  message: string;
  errorCode: number;    // ErrorCode enum: None=0, BadRequest=400, ...
}

interface CreatePlanResponse {
  planId: string;           // GUID
  sessionCount: number;
  reviewTaskCount: number;
  memorizationSessionDays: number[];
}
```

**Error (400 Bad Request):**
```json
{ "data": "", "isSuccess": false, "message": "??? ????? ?????.", "errorCode": 400 }
```

**Unhandled error (500):**
```json
{ "status": 500, "title": "Server Error", "detail": "An unexpected error occurred.", "instance": "/api/plans" }
```
Note: 500s use `ProblemDetails` format (from `ExceptionHandlingMiddleware`), NOT `EndpointResponse`.

### DELETE /api/plans/{id} (Delete Plan)

**Request:**
No body. Path parameter: `{id}` (GUID)

**Response (200 OK):**
```typescript
interface DeletePlanResponse {
  planId: string;
  deletedSessionsCount: number;
  deletedReviewTasksCount: number;
}
```
Wrapped in `EndpointResponse<DeletePlanResponse>`.

**Error (404 Not Found):**
Returned if the plan does not exist, belongs to another user, or has already been soft deleted.
```json
{
  "data": "",
  "isSuccess": false,
  "message": "الخطة غير موجودة أو تم حذفها بالفعل.",
  "errorCode": 404
}
```

### GET /api/quran/metadata (Anonymous)

**Response (200 OK):**
```json
{
  "juzs": [ { "juzNumber": 1, "startPage": 1, "endPage": 21, ... } ],
  "surahs": [ { "id": 1, "name": "...", "nameArabic": "...", "startPage": 1, "endPage": 7, ... } ]
}
```

Full `Juz` and `Surah` entity fields are returned (no projection). Frontend maps these to its `QuranSelectionItem` model.

### Profile Endpoints

| Endpoint | Method | Auth | Notes |
|---|---|---|---|
| `/api/profile/details` | GET | JWT Bearer | Returns ViewProfileResponse with user details |
| `/api/profile/edit` | PUT | JWT Bearer | Accepts EditProfileCommand, returns updated EditProfileResponse |
| `/api/profile/image` | PUT | JWT Bearer | Accepts multipart/form-data for image upload, returns ChangeProfilePhotoResponse |

### Authentication Endpoints

| Endpoint | Method | Auth | Notes |
|---|---|---|---|
| `/api/register` | POST | Anonymous | Returns nothing on success (201) |
| `/api/login` | POST | Anonymous | Returns `EndpointResponse<LoginResponse>` with access + refresh tokens |
| `/api/refresh` | POST | Anonymous | Refresh token rotation |
| `/api/logout` | POST | JWT Bearer | Revokes refresh token |
| `/api/forgot-password` | POST | Anonymous | Rate-limited (5/15min) |
| `/api/reset-password` | POST | Anonymous | Uses OTP/token |
| `/api/confirm-email` | GET/POST | Anonymous | Confirms email |

---

## 12. Current Mismatches / Risks / Technical Debt

### ✅ RESOLVED: `GetAllPlans` and `GetPlanDetails` implemented

Both features are fully implemented under `Features/PlanManagement/Plan/GetAllPlans/` and `Features/PlanManagement/Plan/GetPlanDetails/`.
Supporting internal queries live directly under `Features/PlanManagement/PlanMemorizationSession/GetByPlanId/` and `Features/PlanManagement/PlanReviewTask/GetByPlanId/`.

**Status:** Implemented and Refactored into PlanManagement namespace (2026-07-26).

### ?? `NearReview` task type is unreachable

`ReviewType.NearReview` exists in the enum but is **never assigned anywhere**. All tasks are `FarReview`. The `PlanReviewTask.ReviewType` database column always stores `"FarReview"`.

**Risk:** If frontend logic branches on `NearReview`, it will never trigger.

### ?? 7 review tasks is hardcoded � no relationship to `MemorizationSessionDays`

The business intent may be "one review task per day of the week" (7 days). But the number of memorization days selected by the user has **no effect** on session or review task count. Sessions are determined purely by `totalPages / pagesCountPerSession`. Review tasks are always 7.

**Risk:** A user selecting 3 memorization days per week will get the same 7 review tasks as one selecting 7 days.

### ?? Session count is page-driven, not days-driven

The number of sessions is `Ceil(resolvedPages / pagesCountPerSession)`. The `MemorizationSessionDays` list is stored on `Plan` but **not used** in session generation. Sessions have no assigned day-of-week.

**Potential mismatch:** Frontend may display sessions mapped to specific days. Backend does not enforce this mapping.

### ?? `PlanMemorizationSession` has no day-of-week field

Sessions have `OrderIndex` only � no `DayOfWeek` or `ScheduledDate`. The frontend must derive the schedule from `Plan.MemorizationSessionDays` + `OrderIndex` itself. This logic is not documented and may diverge between frontend and backend.

### ?? CORS is hardcoded to `http://localhost:4200`

Production deployment will break unless this is updated. No environment-based CORS configuration exists.

### ?? SQL Server connection string is in plaintext `appsettings.json`

The `MonsterConnection` string includes username/password. This is a security risk for any public repository or shared codebase. The `.env.example` file exists at repo root, suggesting intent to move secrets, but the connection string has not been moved.

### ?? Hangfire dashboard is publicly accessible in development

`app.UseHangfireDashboard("/hangfire")` has no authentication. Anyone with local access can see and trigger jobs. Acceptable in dev; unacceptable in prod.

### ?? `ICurrentUser` service registered but inconsistently used

`CreatePlanEndpoint` extracts `ClaimTypes.NameIdentifier` inline. Other endpoints may or may not use `ICurrentUser`. No consistent pattern across all endpoints.

### ?? `appsettings.json` SMTP password is empty

`"Password": ""` � email functionality requires a real SMTP password. Must be set via user secrets or env var. Not documented in `.env.example`.

### ?? Weekly Hangfire job: no idempotency guard

If `GenerateWeeklyTasksOrchestrator` runs twice for the same plan before `NextGenerationDate` is advanced (e.g., job retry), it could create duplicate review tasks. The `(PlanId, OrderIndex)` unique index on `PlanReviewTasks` will catch this at the DB level, but the exception handling just rolls back silently.

### ?? Google OAuth flow not fully inspected

The 5-subfolder OAuth flow (`Exchange`, `GoogleLogin`, `GoogleLoginCallback`, `GoogleRegister`, `GoogleRegisterCallback`) was observed but not read in detail. Treat as a black box until inspected.

---

## 13. How to Safely Add or Modify Backend Features

### Adding a new feature slice

1. Create folder: `Features/<Domain>/<FeatureName>/`
2. Create files in this order:
   - `<Name>Command.cs` (or `Query.cs`) � implements `IRequest<TResult>`
   - `<Name>Handler.cs` � implements `IRequestHandler<TCommand, TResult>`
   - `<Name>Validator.cs` (if needed) � extends `AbstractValidator<TCommand>`, auto-registered
   - `<Name>Endpoint.cs` � implements `IEndpoint`, auto-discovered and registered
   - `<Name>Request.cs` � HTTP body DTO (separate from Command)
   - `<Name>Response.cs` � HTTP response DTO
3. Add route constant to `Common/Constants/Routes/ApiRoutes.<FeatureName>.cs` as a partial class
4. Register handler in `Program.cs` DI if it is NOT a MediatR handler (orchestrators and special handlers need manual `AddScoped`)
5. MediatR handlers and FluentValidation validators are auto-registered � no `Program.cs` changes needed for those

### Before changing plan logic

- Read `CreatePlanHandler` ? understand page resolution and the two `SaveChangesAsync` calls
- Read `CreatePlanOrchestrator` ? understand the transaction scope
- Read `CreateMemorizationSessionHandler` ? understand chunk distribution logic
- Read `CreateReviewTaskHandler` ? understand the hardcoded 7-task rule and `AvailableAt` progression
- Check `PlanConfiguration` ? understand which columns are JSON-backed
- Run a migration if any entity field changes: `Add-Migration <name> -Context AppDbContext`
- **Never** run migrations against `QuranDbContext` � it has no migrations

### Before changing an API contract

- Check `CreatePlanRequest.cs` and `CreatePlanResponse.cs` � changes break the Angular frontend
- Search for the contract shape in the Angular project before renaming fields
- Update Section 11 of this file if contracts change

### Before changing authentication behavior

- Check `Program.cs` Identity options (password policy, lockout settings)
- Check `JwtOptions` (token lifetime)
- Check `RequireConfirmedEmail` � turning this off silently allows unconfirmed users to log in
- Refresh token rotation logic is in `RefreshTokenService` + `RefreshHandler`

### After any significant change

1. Verify `AppDbContext` migration is up to date: `Update-Database -Context AppDbContext`
2. Test the happy path of affected endpoints manually (Swagger at `/swagger`)
3. Test validation failure paths (missing required fields, out-of-range values)
4. Test auth: ensure protected endpoints return 401 without token, 403 without required role (if roles added)
5. Verify `CreatePlanOrchestrator` transaction rollback behavior if any step throws
6. Update this file's relevant sections

---

## 14. Known Status Map

| Area | Status | Notes |
|---|---|---|
| User registration (email/password) | ? Implemented | Email confirmation required |
| Login with JWT + refresh | ? Implemented | 15-min access, hashed refresh |
| Google OAuth | ? Implemented | Credentials via env vars |
| Forgot/Reset password (OTP) | ? Implemented | Rate-limited, memory cache OTP |
| Email confirmation | ? Implemented | Token-based, 24h lifetime |
| Logout (refresh revocation) | ? Implemented | |
| Refresh token cleanup (background) | ? Implemented | Runs every 24h |
| View Profile Details | 🟢 Implemented | `/api/profile/details` |
| Edit Profile Info | 🟢 Implemented | `/api/profile/edit` |
| Change Profile Photo | 🟢 Implemented | `/api/profile/image` |
| GET /api/quran/metadata | ? Implemented | Anonymous, SQLite-backed |
| POST /api/plans (create plan) | ? Implemented | Full slice with validation, orchestration, transaction |
| Session distribution algorithm | ? Implemented | Page-count-driven, remainder to earliest |
| Review task creation (7 FarReview) | ? Implemented | Hardcoded 7 tasks |
| Weekly review task regeneration (Hangfire) | ? Implemented | Midnight EGY time |
| GET /api/plans (list user plans) | ✅ Implemented | `GetAllPlans` slice under PlanManagement/Plan — JWT Bearer, returns summary list |
| GET /api/plans/{id} (plan details) | ✅ Implemented | `GetPlanDetails` slice under PlanManagement/Plan — JWT Bearer, orchestrated response |
| NearReview task type | ? Not implemented | Enum exists, never assigned |
| Day-of-week assignment to sessions | ? Not implemented | Backend stores days list, sessions have no day field |
| Plan update/edit | ? Not planned | No endpoint or handler |
| Plan cancellation | ? Not planned | Status enum has Cancelled, no endpoint |
| Session completion tracking | ? Not planned | Status field exists, no endpoint |
| Review task result recording | ? Not planned | Result field exists, no endpoint |
| CORS for production | ?? Needs work | Hardcoded localhost:4200 |
| Connection string security | ?? Risk | Plaintext SQL credentials in appsettings.json |
| Hangfire dashboard auth | ?? Dev only | No auth guard |
| GetAllPlans / GetPlanDetails contracts | ✅ Implemented | Established under PlanManagement/Plan |
| Soft Delete plans (DELETE /api/plans/{id}) | 🟢 Implemented | Transactional cascade soft-delete (sessions + review tasks + plans) |

---

## 15. Update Policy for This File

This file is a **living backend reference**. It becomes harmful if left stale.

**Required updates after each significant backend task:**

| Change | Section(s) to update |
|---|---|
| New endpoint added | 4 Structure, 5 Lifecycle, 11 Contracts, 14 Status Map |
| Endpoint contract changed | 11 Contracts, 9 if plan-related |
| Business rule added or modified | 10 Business Rules |
| New entity or field added | 6 Persistence, 8 Plan Domain |
| Mismatch resolved | Remove from 12, update 14 Status Map |
| Feature completed (was partial) | Update 14 Status Map |
| Security issue fixed | Update 12 and 13 |
| New background job added | 5 Lifecycle, 14 Status Map |
| Auth behavior changed | 7 Authentication |

**Who updates:** The person (human or AI agent) completing the task is responsible for updating the relevant sections before marking the task done.

**Rule:** Never leave this file describing a mismatch that was actually fixed, or describing a feature as implemented when it was reverted.

---

## 16. Quick Reference Cheat Sheet

### First files to inspect for any new task

```
Program.cs                              ? DI wiring, middleware order
Common/Constants/Routes/ApiRoutes.cs    ? all route definitions
Common/Models/EndpointResponse.cs       ? HTTP response envelope
Features/<Domain>/<Feature>/            ? self-contained slice
Persistence/AppDbContext.cs             ? what is persisted
Persistence/Configurations/             ? EF column mappings (JSON columns!)
```

### Critical feature slices

```
Features/PlanManagement/Plan/CreatePlan/                  - most complex feature — read all 7 files
Features/PlanManagement/Plan/GetAllPlans/                 - list user plans read slice
Features/PlanManagement/Plan/GetPlanDetails/              - plan details read slice
Features/PlanManagement/PlanMemorizationSession/Commands/ - session distribution
Features/PlanManagement/PlanReviewTask/Distant/Commands/  - review task creation
Features/PlanManagement/PlanReviewTask/Distant/           - Hangfire weekly job
Features/Authentication/Login/                            - reference for auth flow pattern
Features/Quran/GetMetadata/                               - reference for simple read endpoint
Features/Profile/                                         - reference for profile and file upload endpoints
```

### Important DbContexts

| Context | DB | Purpose |
|---|---|---|
| `AppDbContext` | SQL Server | Users, plans, sessions, review tasks, refresh tokens |
| `QuranDbContext` | SQLite (bundled) | Read-only Quran metadata (Surahs, Juzs) |

### Key entities

`AppUser`, `RefreshToken`, `Plan`, `PlanMemorizationSession`, `PlanReviewTask`, `Juz`, `Surah`

### Key contracts

`CreatePlanRequest` ? `CreatePlanCommand` ? `CreatePlanResult` ? `CreatePlanResponse`  
`EndpointResponse<T>` (HTTP) | `RequestResult<T>` (internal handlers)

### Common pitfalls

| Pitfall | Avoid by |
|---|---|
| `QuranDbContext` migration | Never run `Add-Migration` for it |
| Changing JSON-backed list fields without value comparer | Always use `SetValueComparer` in configuration |
| Adding a new endpoint without route constant | Always add to `ApiRoutes.<Name>.cs` |
| Forgetting to register orchestrators in DI | Check `Program.cs` � MediatR handlers are auto-registered, orchestrators are NOT |
| Two `SaveChangesAsync` in plan creation | This is intentional � Plan.Id needed before sessions/tasks |
| CORS in production | Update `FrontendPolicy` origins before deploying |
| `NearReview` assumed to work | It is defined but never created |
| Type ambiguity between Plan entity and Plan folder | In PlanManagement/Plan slices, instantiate the domain entity via fully-qualified Hafizun.Domain.Entities.Plan |

### Sections to update after changes

�4 Structure | �5 Lifecycle | �6 Persistence | �7 Auth | �8 Plan Domain | �9 Create Plan | �10 Rules | �11 Contracts | �12 Risks | �14 Status Map



