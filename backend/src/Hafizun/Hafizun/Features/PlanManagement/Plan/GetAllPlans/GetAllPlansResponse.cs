using Hafizun.Domain.Enums;

namespace Hafizun.Features.PlanManagement.Plan.GetAllPlans
{
    /// <summary>
    /// Lightweight plan summary DTO for the plans listing page.
    /// Intentionally omits nested session/task details.
    /// </summary>
    public class GetAllPlansResponse
    {
        public Guid PlanId { get; init; }

        public string PlanName { get; init; } = string.Empty;

        public PlanStatus Status { get; init; }

        public DateTime StartDate { get; init; }

        public List<Day> MemorizationSessionDays { get; init; } = new();

        public int MemorizedPagesCount { get; init; }

        // Summary counts for frontend listing cards
        public int MemorizationSessionCount { get; init; }
        public int CompletedMemorizationSessionCount { get; init; }

        public int ReviewTaskCount { get; init; }
        public int CompletedReviewTaskCount { get; init; }

        public int RemainingWeeks { get; init; }
    }
}
