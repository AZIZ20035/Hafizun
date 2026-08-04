using MediatR;

namespace Hafizun.Features.PlanManagement.PlanMemorizationSession.GetByPlanId
{
    /// <summary>
    /// Internal query that retrieves memorization sessions for a given plan.
    /// Ownership must be verified by the caller before sending this query.
    /// </summary>
    public class GetPlanMemorizationSessionsQuery : IRequest<List<GetPlanMemorizationSessionsResponse>>
    {
        public Guid PlanId { get; init; }
    }
}
