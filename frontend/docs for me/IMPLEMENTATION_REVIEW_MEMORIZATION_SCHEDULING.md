# IMPLEMENTATION_REVIEW_MEMORIZATION_SCHEDULING.md

## 1. Feature Overview

This implementation adds a complete schedule lifecycle for memorization sessions in the Hafizun backend. When a user creates a plan with selected memorization days (e.g. Monday and Thursday), the system:

- Immediately makes the first memorization session `Available` with a deadline set to the next selected memorization day strictly after the creation date.
- Tracks consecutive missed deadlines with a `ConsecutiveAbsenceBalance` counter on the plan.
- Reschedules the same session (not the next one) when a deadline is missed or the session fails the 90% accuracy threshold.
- Unlocks the next session only when the current one is successfully passed (accuracy >= 90%).
- Automatically closes the plan (`PlanStatus.Closed`) when `ConsecutiveAbsenceBalance` reaches -3.

---

## 2. Final Business Rules Implemented

| Rule | Enforcement Location |
|---|---|
| First session Available, rest Locked on plan creation/edit | `CreateMemorizationSessionHandler`, `EditMemorizationSessionsHandler` |
| First session ExpireAt = next selected day strictly after today | `EgyptDateTimeHelper.ComputeExpireAtUtc()` |
| AccuracyPercentage >= 90 => session Completed, next session unlocked | `EndLiveSessionHandler.ApplyMemorizationSessionCompletionRulesAsync()` |
| AccuracyPercentage < 90 => same session rescheduled, no balance change | `EndLiveSessionHandler.ApplyMemorizationSessionCompletionRulesAsync()` |
| Missed deadline => absence balance -1, same session rescheduled | `ProcessExpiredMemorizationSessionsOrchestrator.ExecuteAsync()` |
| Balance = -3 => `Plan.Status = Closed` | `ProcessExpiredMemorizationSessionsOrchestrator.ExecuteAsync()` |
| Closed plan => cannot start memorization session | `StartLiveSessionHandler.Handle()` |
| Success => absence balance += 1 (never positive) | `EndLiveSessionHandler.ApplyMemorizationSessionCompletionRulesAsync()` |
| Missed session NEVER unlocks next session | Enforced in both expiry job and EndLiveSession |

---

## 3. Exact Egypt/Date/Deadline Policy

- **Timezone:** Egypt Standard Time — `TimeZoneInfo.FindSystemTimeZoneById("Egypt Standard Time")` (UTC+2, no DST change for Egypt).
- **All stored timestamps:** UTC (`DateTime.UtcNow`, stored as `datetime2` in SQL Server).
- **Egypt local date:** Derived by `TimeZoneInfo.ConvertTimeFromUtc(utcNow, EgyptTimeZone)`.
- **Expiry clock-time:** 23:59:59.999 Egypt local time on the deadline day, converted to UTC. This gives users the full calendar day to complete the session.
- **Strictly-after rule:** When computing the next deadline from reference date D, the result is always the **first** date D+1, D+2, ... whose `DayOfWeek` is in the selected memorization days. The date D itself is never chosen even if it matches.
- **Helper:** `Common/Services/EgyptDateTimeHelper.cs` — all date logic is centralised here.

---

## 4. First-Session Scheduling Examples

| Plan Created | Selected Days | First ExpireAt (Egypt date) |
|---|---|---|
| Saturday 2026-08-15 | Monday, Thursday | Monday 2026-08-17 |
| Monday 2026-08-17 | Monday, Thursday | Thursday 2026-08-20 |
| Thursday 2026-08-20 | Monday, Thursday | Monday 2026-08-24 |
| Friday 2026-08-21 | Friday only | Friday 2026-08-28 |

---

## 5. Success Behavior (accuracy >= 90%)

1. `memSession.Status = PlanItemStatus.Completed`
2. `memSession.CompletedAt = nowUtc`
3. `plan.ConsecutiveAbsenceBalance = Math.Min(0, balance + 1)` — never exceeds 0.
4. Find next non-deleted `PlanItemStatus.Locked` session by `OrderIndex`.
5. If found AND plan is still `Active`:
   - `nextSession.Status = Available`
   - `nextSession.AvailableAt = nowUtc`
   - `nextSession.ExpireAt = ComputeExpireAtUtc(todayEgypt, selectedDays)`
6. Log the unlock. If no next session exists, log "all sessions completed."

---

## 6. Failed-Attempt Behavior (accuracy < 90%)

1. Session remains `Status = Available` (unchanged).
2. `session.AvailableAt` is **not** changed.
3. `session.ExpireAt = ComputeExpireAtUtc(todayEgypt, selectedDays)` — new deadline strictly after today.
4. `plan.ConsecutiveAbsenceBalance` is **not** changed.
5. No next session is unlocked.
6. The `RecitationResult` is still persisted with the actual accuracy for history.
7. The user may retry before the new deadline.

---

## 7. Missed-Deadline Behavior

Triggered by the daily Hangfire job `ProcessExpiredMemorizationSessionsJob` (00:05 Egypt time).

1. Query: `Available` sessions where `ExpireAt <= nowUtc`, plan `Active`, not soft-deleted.
2. For each expired session (per-session transaction):
   - Re-load session inside transaction for idempotency.
   - `plan.ConsecutiveAbsenceBalance -= 1`
   - If `balance > -3`: reschedule -> `session.ExpireAt = ComputeExpireAtUtc(deadlineEgyptDate, selectedDays)`
   - If `balance <= -3`: set `balance = -3`, set `plan.Status = Closed`. Do **not** reschedule.
3. Commit transaction per session.

---

## 8. Missed Session Does NOT Unlock the Next Session

> **A missed session does not unlock the next session; the same session remains available and receives the next eligible deadline.**

This is explicitly enforced in `ProcessExpiredMemorizationSessionsOrchestrator` which never touches any `Locked` session. The same `Available` session simply gets a new `ExpireAt`. The next Locked session's `Status` is not changed.

---

## 9. Consecutive Absence Balance Examples

| Balance | Event | New Balance | Action |
|---|---|---|---|
| 0 | Missed | -1 | Reschedule same session |
| -1 | Missed | -2 | Reschedule same session |
| -2 | Missed | -3 | Plan Closed |
| -2 | Success (>=90%) | -1 | Unlock next session |
| -1 | Success | 0 | Unlock next session |
| 0 | Success | 0 | Unlock next session (already at max) |
| 0 | Failed (<90%) | 0 | Reschedule same session (no balance change) |

---

## 10. Plan Closure Behavior at -3

- `plan.Status = PlanStatus.Closed` (new enum value added to `PlanStatus`).
- The same `Available` session is **not** rescheduled.
- No next sessions are unlocked.
- `StartLiveSessionHandler` returns `ErrorCode.BadRequest` with Arabic message "لا يمكن بدء جلسة في خطة مغلقة."
- All existing session/plan data is preserved. No hard deletes.
- Manual re-activation is **future work** (not implemented).

---

## 11. Hangfire Job Behavior and Schedule

| Job class | Hangfire ID | Cron | Timezone |
|---|---|---|---|
| `WeeklyTasksJob` | "Generate Weekly Tasks" | `0 0 * * *` (00:00) | Egypt Standard Time |
| `ProcessExpiredMemorizationSessionsJob` | "Process Expired Memorization Sessions" | `5 0 * * *` (00:05) | Egypt Standard Time |

**Expiry job behavior:**
- Batches of up to 50 sessions at a time.
- Per-session database transactions for isolation.
- Idempotent: rescheduled sessions have future `ExpireAt`, so re-running does not reprocess them.
- Skips safely: closed plans, deleted plans/sessions, already-completed sessions, sessions without `ExpireAt`, corrupt `MemorizationSessionDays`.
- Structured logging via `ILogger` for every miss, balance change, reschedule, and closure.

---

## 12. Database/Entity Changes

### `Plan` entity
- Added: `public int ConsecutiveAbsenceBalance { get; set; } = 0;`

### `PlanMemorizationSession` entity
- Added: `public DateTime? AvailableAt { get; set; }`
- Added: `public DateTime? ExpireAt { get; set; }`

### `PlanStatus` enum
- Added: `Closed` — plan auto-closed after 3 consecutive missed deadlines.

### EF Configurations
- `PlanConfiguration.cs`: added `ConsecutiveAbsenceBalance` with `HasDefaultValue(0)`.
- `PlanMemorizationSessionConfiguration.cs`: added `AvailableAt`, `ExpireAt`; added composite index `IX_PlanMemorizationSessions_Status_ExpireAt`.

---

## 13. Migration Added

**Migration name:** `20260813154000_AddMemorizationSchedulingFields`

**File:** `src/Hafizun/Hafizun/Migrations/20260813154000_AddMemorizationSchedulingFields.cs`

**Changes:**
- `Plans.ConsecutiveAbsenceBalance` — `int NOT NULL DEFAULT 0`
- `PlanMemorizationSessions.AvailableAt` — `datetime2 NULL`
- `PlanMemorizationSessions.ExpireAt` — `datetime2 NULL`
- Index `IX_PlanMemorizationSessions_Status_ExpireAt` on `(Status, ExpireAt)`

> **Important:** The `dotnet ef migrations add` command could not execute automatically because the running server process held `Hafizun.exe` locked (MSB3027/MSB3021). The migration was created manually. **Apply by stopping the server and running:**
> ```powershell
> dotnet ef database update --project src/Hafizun/Hafizun/Hafizun.csproj --context AppDbContext
> ```

---

## 14. Files Added

| File | Purpose |
|---|---|
| `Common/Services/EgyptDateTimeHelper.cs` | Centralised Egypt-timezone date helper |
| `Common/Constants/MemorizationSchedulingConstants.cs` | Named constants: `PassThreshold = 90.0`, `ClosureAbsenceBalance = -3` |
| `Features/PlanManagement/PlanMemorizationSession/ExpiryJob/ProcessExpiredMemorizationSessionsOrchestrator.cs` | Daily expiry business logic |
| `Features/PlanManagement/PlanMemorizationSession/ExpiryJob/ProcessExpiredMemorizationSessionsJob.cs` | Hangfire job class (thin wrapper) |
| `Migrations/20260813154000_AddMemorizationSchedulingFields.cs` | EF Core migration |
| `tests/Hafizun.Tests/MemorizationScheduling/EgyptDateTimeHelperTests.cs` | Unit tests for scheduling helper |

---

## 15. Files Modified

| File | Why Modified | What Changed |
|---|---|---|
| `Domain/Enums/PlanStatus.cs` | Added Closed status | New `Closed` enum value |
| `Domain/Entities/Plan.cs` | New absence balance field | Added `ConsecutiveAbsenceBalance` |
| `Domain/Entities/PlanMemorizationSession.cs` | New scheduling fields | Added `AvailableAt`, `ExpireAt` |
| `Persistence/Configurations/PlanConfiguration.cs` | EF config | Added `ConsecutiveAbsenceBalance` `HasDefaultValue(0)` |
| `Persistence/Configurations/PlanMemorizationSessionConfiguration.cs` | EF config + index | Added `AvailableAt`, `ExpireAt`; composite index |
| `PlanMemorizationSession/Create/CreateMemorizationSessionCommand.cs` | New field needed | Added `MemorizationSessionDays` |
| `PlanMemorizationSession/Create/CreateMemorizationSessionHandler.cs` | Schedule first session | Sets `AvailableAt`/`ExpireAt` using `EgyptDateTimeHelper` |
| `PlanMemorizationSession/Edit/EditMemorizationSessionsCommand.cs` | New field needed | Added `MemorizationSessionDays` |
| `PlanMemorizationSession/Edit/EditMemorizationSessionsHandler.cs` | Schedule first regenerated session | Sets `AvailableAt`/`ExpireAt` |
| `Plan/CreatePlan/CreatePlanOrchestrator.cs` | Pass days to create command | Added `MemorizationSessionDays` to command |
| `Plan/EditPlan/EditPlanOrchestrator.cs` | Pass days to edit command | Added `MemorizationSessionDays` to command |
| `LiveRecitation/EndLiveSession/EndLiveSessionHandler.cs` | Core scheduling rules on completion | Added pass/fail/closed logic via `ApplyMemorizationSessionCompletionRulesAsync()` |
| `LiveRecitation/StartLiveSession/StartLiveSessionHandler.cs` | Block Closed plan starts | Added `PlanStatus.Closed` guard |
| `Common/Extensions/HangfireExtensions.cs` | Register new job | Added `ProcessExpiredMemorizationSessionsJob` at 00:05 Egypt |
| `Program.cs` | Register DI services | Added two new `AddScoped<>` registrations |
| `.docs/AI_CONTEXT_BACKEND.md` | Documentation | Added scheduling feature summary section |

---

## 16. API Contract Changes

**No new HTTP endpoints were added.**

| Endpoint | Change |
|---|---|
| `GET /api/plans/{id}` | No change yet. `availableAt`/`expireAt` exist in DB but are not yet projected in response DTOs (frontend follow-up). |
| `POST /api/live-recitation/session/start` | Returns `400 Bad Request` for `PlanStatus.Closed` plans (new guard). |
| `DELETE /api/live-recitation/session/end/{sessionId}` | Response shape unchanged. Internally: pass/fail scheduling rules applied. |

---

## 17. Legacy/Backward Compatibility

- Existing `Plans` rows get `ConsecutiveAbsenceBalance = 0` automatically via column default.
- Existing `PlanMemorizationSessions` rows get `AvailableAt = NULL`, `ExpireAt = NULL`.
- The expiry job requires `ExpireAt != null && ExpireAt <= nowUtc` — existing rows with null are never processed as expired.
- Corrupt/missing `MemorizationSessionDays` in legacy plans are logged as skipped by the expiry job.
- `PlanStatus.Closed` is stored as the string "Closed" via `HasConversion<string>()` — existing "Active", "Draft", etc. rows are unaffected.

---

## 18. Tests Added/Updated

**Added:** `tests/Hafizun.Tests/MemorizationScheduling/EgyptDateTimeHelperTests.cs`

Tests cover (17 test cases):
- Day enum mapping (all 7 values)
- Saturday creation -> Monday/Thursday rhythm -> Monday
- Monday creation -> Thursday (today excluded)
- Thursday creation -> next Monday (today excluded)
- One selected day -> advances 7 days
- Multiple selected days -> picks closest
- Empty days -> throws
- `EndOfDayEgyptUtc` UTC correctness
- `ComputeExpireAtUtc` scenarios (3 cases)
- `ToEgyptDate` UTC midnight crossing (2 cases)

---

## 19. Commands Actually Run and Results

| Command | Result |
|---|---|
| `dotnet build src/.../Hafizun.csproj --no-restore -clp:ErrorsOnly` | Only MSB3027/MSB3021 file-lock errors (server running). **Zero C# compilation errors.** |
| `dotnet ef migrations add AddMemorizationSchedulingFields ...` | Failed with `Build failed` — same file-lock issue. Migration created manually. |
| `dotnet test tests/.../Hafizun.Tests.csproj` | Test DLL not found (rebuild required). Code compiles without errors (confirmed from build output). |

---

## 20. Known Limitations

1. **`GetPlanDetails` DTOs not updated** to expose `AvailableAt`/`ExpireAt` in HTTP responses yet.
2. **`ConsecutiveAbsenceBalance` not in API response** — internal field only.
3. **Plan re-activation** (reopening Closed plans) not implemented — future work.
4. **Migration must be applied manually** after stopping the server (`dotnet ef database update`).
5. **`CloseHandler` (NearReview)** still not wired into plan creation/edit — pre-existing technical debt.

---

## 21. Recommended Frontend Follow-Up Items

> No frontend code was modified.

1. **Display session deadline:** Update `GetPlanDetails` orchestrator to project `availableAt` and `expireAt` from session entities. Show countdown timer/deadline label per session card.
2. **Closed plan UI:** When `plan.status === "Closed"`, show a banner and disable all "Start Session" buttons. The API returns 400 with message "لا يمكن بدء جلسة في خطة مغلقة.".
3. **Retry prompt after failure:** When `endSession` accuracy < 90%, the session stays `Available`. Show a retry prompt with the new `expireAt` deadline.
4. **Absence balance indicator (optional):** If product-approved, expose `ConsecutiveAbsenceBalance` in Plan Details response. Show warning indicators at -1 and -2 before closure.
5. **Session status badges:** `Locked`, `Available`, `Completed` already distinguishable via `status` field. No backend changes needed.
