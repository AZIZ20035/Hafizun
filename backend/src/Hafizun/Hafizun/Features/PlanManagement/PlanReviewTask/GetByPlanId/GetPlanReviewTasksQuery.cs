using MediatR;

namespace Hafizun.Features.PlanManagement.PlanReviewTask.GetByPlanId
{
    /// <summary>
    /// Internal query that retrieves review tasks for a given plan.
    /// Ownership must be verified by the caller before sending this query.
    /// </summary>
    public class GetPlanReviewTasksQuery : IRequest<List<GetPlanReviewTasksResponse>>
    {
        public Guid PlanId { get; init; }
    }
}
