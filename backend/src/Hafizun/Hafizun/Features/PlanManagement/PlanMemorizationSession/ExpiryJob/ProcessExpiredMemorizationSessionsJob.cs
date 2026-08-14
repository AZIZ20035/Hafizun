namespace Hafizun.Features.PlanManagement.PlanMemorizationSession.ExpiryJob
{
    /// <summary>
    /// Hangfire job class that triggers the daily memorization session expiry processing.
    ///
    /// Registered via <see cref="Hafizun.Common.Extensions.HangfireExtensions"/> to run
    /// daily at midnight Egypt Standard Time, after the existing WeeklyTasksJob.
    ///
    /// The job detects Available memorization sessions whose ExpireAt deadline has passed,
    /// decrements the plan's ConsecutiveAbsenceBalance, reschedules the same session
    /// (or closes the plan at balance -3). See <see cref="ProcessExpiredMemorizationSessionsOrchestrator"/>
    /// for the full business rules.
    /// </summary>
    public sealed class ProcessExpiredMemorizationSessionsJob
    {
        private readonly ProcessExpiredMemorizationSessionsOrchestrator _orchestrator;

        public ProcessExpiredMemorizationSessionsJob(
            ProcessExpiredMemorizationSessionsOrchestrator orchestrator)
        {
            _orchestrator = orchestrator;
        }

        public async Task Execute()
        {
            await _orchestrator.ExecuteAsync();
        }
    }
}
