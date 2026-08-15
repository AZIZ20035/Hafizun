using Hafizun.Features.PlanManagement.PlanMemorizationSession.GetByPlanId;
using Hafizun.Features.PlanManagement.PlanReviewTask.GetByPlanId;

namespace Hafizun.Features.PlanManagement.Plan.GetPlanDetails
{
    /// <summary>
    /// Full plan details response returned by GET /api/plans/{id}.
    /// Composed by <see cref="GetPlanDetailsOrchestrator"/> from:
    ///   – basic plan metadata
    ///   – memorization sessions collection
    ///   – review tasks collection
    /// </summary>
    public class GetPlanDetailsResponse
    {
        public Guid PlanId { get; init; }

        public string PlanName { get; init; } = string.Empty;

        public Domain.Enums.PlanStatus Status { get; init; }

        /// <summary>
        /// The plan's consecutive absence balance. Range: [-3, 0].
        /// Used by the frontend to display remaining absences before closure:
        ///   remaining = max(0, 3 - abs(min(consecutiveAbsenceBalance, 0)))
        /// </summary>
        public int ConsecutiveAbsenceBalance { get; init; }

        public DateTime CreatedAt { get; init; }

        public DateTime NextGenerationDate { get; init; }

        public DateTime UpdatedAt { get; init; }

        public List<Domain.Enums.Day> MemorizationSessionDays { get; init; } = new();

        public int PagesCountPerSession { get; init; }

        public List<int> MemorizationPageNumbers { get; init; } = new();

        public List<int> ReviewPageNumbers { get; init; } = new();

        public List<GetPlanMemorizationSessionsResponse> MemorizationSessions { get; init; } = new();

        public List<GetPlanReviewTasksResponse> ReviewTasks { get; init; } = new();
    }
}
