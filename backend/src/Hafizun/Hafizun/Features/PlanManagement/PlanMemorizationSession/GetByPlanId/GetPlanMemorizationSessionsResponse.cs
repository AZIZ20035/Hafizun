using Hafizun.Domain.Enums;

namespace Hafizun.Features.PlanManagement.PlanMemorizationSession.GetByPlanId
{
    /// <summary>
    /// DTO representing a single memorization session for the plan-details view.
    /// </summary>
    public class GetPlanMemorizationSessionsResponse
    {
        public Guid SessionId { get; init; }

        public int OrderIndex { get; init; }

        public List<int> Pages { get; init; } = new();

        public PlanItemStatus Status { get; init; }

        public DateTime? CompletedAt { get; init; }
    }
}
