using Hafizun.Common.Constants;
using Hafizun.Common.Contracts;
using Hafizun.Domain.Enums;
using Hafizun.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Hafizun.Features.PlanManagement.PlanMemorizationSession.ExpiryJob
{
    /// <summary>
    /// Orchestrates the daily memorization session expiry processing.
    ///
    /// For each Active, non-deleted plan that has an Available memorization session
    /// whose ExpireAt has passed (according to Egypt local time / UTC), this orchestrator:
    ///
    ///   1. Decrements the plan's ConsecutiveAbsenceBalance by 1.
    ///   2a. If balance is still above ClosureAbsenceBalance (-3):
    ///       - Keeps the same session Available.
    ///       - Moves its ExpireAt to the next selected memorization day strictly after
    ///         the expired deadline's Egypt local date.
    ///       - Does NOT unlock the next session.
    ///   2b. If balance reaches ClosureAbsenceBalance (-3):
    ///       - Sets plan.Status = Closed.
    ///       - Does NOT reschedule the session.
    ///       - Does NOT unlock any session.
    ///
    /// Idempotency: after rescheduling, the session's new ExpireAt is in the future,
    /// so re-running the job will no longer pick up the same session.
    ///
    /// Skips safely: Closed plans, deleted plans/sessions, Completed sessions, sessions
    /// without ExpireAt, and sessions with invalid/corrupt legacy schedule data.
    /// </summary>
    public class ProcessExpiredMemorizationSessionsOrchestrator
    {
        private readonly AppDbContext _context;
        private readonly ILogger<ProcessExpiredMemorizationSessionsOrchestrator> _logger;
        private readonly IEgyptDateTimeHelper _egyptDateTime;

        public ProcessExpiredMemorizationSessionsOrchestrator(
            AppDbContext context,
            ILogger<ProcessExpiredMemorizationSessionsOrchestrator> logger,
            IEgyptDateTimeHelper egyptDateTime)
        {
            _context = context;
            _logger = logger;
            _egyptDateTime = egyptDateTime;
        }

        public async Task ExecuteAsync(CancellationToken cancellationToken = default)
        {
            var nowUtc = _egyptDateTime.UtcNow();
            _logger.LogInformation("ProcessExpiredMemorizationSessions: starting run at {NowUtc}.", nowUtc);

            int totalSessionsProcessed = 0;
            int totalPlansClosed = 0;
            int totalRescheduled = 0;
            int totalSkipped = 0;

            // Query: Available sessions whose ExpireAt has already passed.
            // Join plan to also get status, absence balance, and memorization days.
            // Only Active plans, non-deleted plans, non-deleted sessions.
            // Paging is done via batch to avoid locking the whole table.
            const int batchSize = 50;
            int skip = 0;

            while (true)
            {
                var expiredSessions = await _context.PlanMemorizationSessions
                    .Include(s => s.Plan)
                    .Where(s =>
                        !s.IsDeleted &&
                        !s.Plan.IsDeleted &&
                        s.Plan.Status == PlanStatus.Active &&
                        s.Status == PlanItemStatus.Available &&
                        s.ExpireAt != null &&
                        s.ExpireAt <= nowUtc)
                    .OrderBy(s => s.Id)
                    .Skip(skip)
                    .Take(batchSize)
                    .ToListAsync(cancellationToken);

                if (expiredSessions.Count == 0)
                    break;

                foreach (var session in expiredSessions)
                {
                    using var tx = await _context.Database.BeginTransactionAsync(cancellationToken);
                    try
                    {
                        // Re-load the session inside the transaction to detect concurrent changes
                        var freshSession = await _context.PlanMemorizationSessions
                            .Include(s => s.Plan)
                            .FirstOrDefaultAsync(
                                s => s.Id == session.Id && !s.IsDeleted,
                                cancellationToken);

                        if (freshSession is null)
                        {
                            _logger.LogWarning("ExpiryJob: session {SessionId} was deleted between load and processing; skipping.", session.Id);
                            totalSkipped++;
                            await tx.RollbackAsync(cancellationToken);
                            continue;
                        }

                        var plan = freshSession.Plan;

                        // Skip if plan was closed or soft-deleted between the batch load and now
                        if (plan.IsDeleted || plan.Status == PlanStatus.Closed)
                        {
                            _logger.LogDebug("ExpiryJob: plan {PlanId} is deleted or closed; skipping session {SessionId}.", plan.Id, freshSession.Id);
                            totalSkipped++;
                            await tx.RollbackAsync(cancellationToken);
                            continue;
                        }

                        // Skip if session was completed between the batch load and now (concurrent end-live-session)
                        if (freshSession.Status == PlanItemStatus.Completed)
                        {
                            _logger.LogDebug("ExpiryJob: session {SessionId} was completed between load and processing; skipping.", freshSession.Id);
                            totalSkipped++;
                            await tx.RollbackAsync(cancellationToken);
                            continue;
                        }

                        // Skip if ExpireAt has been updated (rescheduled) and is now in the future
                        if (freshSession.ExpireAt == null || freshSession.ExpireAt > nowUtc)
                        {
                            _logger.LogDebug("ExpiryJob: session {SessionId} ExpireAt was updated to the future; skipping.", freshSession.Id);
                            totalSkipped++;
                            await tx.RollbackAsync(cancellationToken);
                            continue;
                        }

                        // Validate selected days — skip if corrupt/empty to avoid crashing
                        if (plan.MemorizationSessionDays == null || plan.MemorizationSessionDays.Count == 0)
                        {
                            _logger.LogWarning(
                                "ExpiryJob: plan {PlanId} has no MemorizationSessionDays; cannot reschedule session {SessionId}. Skipping.",
                                plan.Id, freshSession.Id);
                            totalSkipped++;
                            await tx.RollbackAsync(cancellationToken);
                            continue;
                        }

                        // ── Decrement absence balance ────────────────────────────────────────
                        plan.ConsecutiveAbsenceBalance -= 1;

                        _logger.LogInformation(
                            "ExpiryJob: session {SessionId} (plan {PlanId}) missed deadline {ExpireAt}. Absence balance: {Balance}.",
                            freshSession.Id, plan.Id, freshSession.ExpireAt, plan.ConsecutiveAbsenceBalance);

                        if (plan.ConsecutiveAbsenceBalance <= MemorizationSchedulingConstants.ClosureAbsenceBalance)
                        {
                            // ── PLAN CLOSURE PATH ───────────────────────────────────────────
                            plan.ConsecutiveAbsenceBalance = MemorizationSchedulingConstants.ClosureAbsenceBalance;
                            plan.Status = PlanStatus.Closed;

                            _logger.LogWarning(
                                "ExpiryJob: plan {PlanId} reached absence balance {Balance}. Plan is now Closed. Session {SessionId} is NOT rescheduled.",
                                plan.Id, plan.ConsecutiveAbsenceBalance, freshSession.Id);

                            totalPlansClosed++;
                        }
                        else
                        {
                            // ── RESCHEDULE PATH ─────────────────────────────────────────────
                            // Move the same session's ExpireAt to the next selected day strictly
                            // after the expired deadline's Egypt local date.
                            var deadlineEgyptDate = _egyptDateTime.ToEgyptDate(freshSession.ExpireAt!.Value);
                            var newExpireAt = _egyptDateTime.ComputeExpireAtUtc(deadlineEgyptDate, plan.MemorizationSessionDays);
                            freshSession.ExpireAt = newExpireAt;
                            // Mark as retry/recovery window — user can start anytime in AvailableAt..ExpireAt.
                            // Once false, remains false for this session.
                            freshSession.IsFirstAttemptWindow = false;

                            _logger.LogInformation(
                                "ExpiryJob: session {SessionId} remains Available. New ExpireAt: {NewExpireAt}. IsFirstAttemptWindow=false (absence/retry). Balance: {Balance}.",
                                freshSession.Id, newExpireAt, plan.ConsecutiveAbsenceBalance);

                            totalRescheduled++;
                        }

                        await _context.SaveChangesAsync(cancellationToken);
                        await tx.CommitAsync(cancellationToken);
                        totalSessionsProcessed++;
                    }
                    catch (Exception ex)
                    {
                        await tx.RollbackAsync(cancellationToken);
                        _logger.LogError(
                            ex,
                            "ExpiryJob: unexpected error processing session {SessionId}; transaction rolled back. Continuing with next session.",
                            session.Id);
                        totalSkipped++;
                    }
                }

                // If we processed a full batch, there may be more — but since processed sessions
                // now have a future ExpireAt (or plan is Closed), we can restart from skip=0.
                // We break when the query returns fewer than batchSize.
                if (expiredSessions.Count < batchSize)
                    break;

                // Restart from 0 since the query filters by ExpireAt <= nowUtc, and we already
                // rescheduled those sessions (their ExpireAt is now > nowUtc).
                skip = 0;
            }

            _logger.LogInformation(
                "ProcessExpiredMemorizationSessions: completed. Processed={Processed}, Rescheduled={Rescheduled}, PlansClosed={PlansClosed}, Skipped={Skipped}.",
                totalSessionsProcessed, totalRescheduled, totalPlansClosed, totalSkipped);
        }
    }
}
