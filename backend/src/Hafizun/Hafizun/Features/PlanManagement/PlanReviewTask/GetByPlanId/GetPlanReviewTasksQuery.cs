using MediatR;
using Hafizun.Common.Models;

namespace Hafizun.Features.PlanManagement.PlanReviewTask.GetByPlanId
{
    /// <summary>
    /// Internal query that retrieves review tasks for a given plan.
    /// Ownership is enforced by the handler using the authenticated user id.
    /// </summary>
    public class GetPlanReviewTasksQuery : IRequest<PagedResponse<GetPlanReviewTasksResponse>>
    {
        public Guid PlanId { get; init; }
        public string UserId { get; init; }

        /// <summary>
        /// Optional 1-based page number. When null, the handler returns the full result set.
        /// </summary>
        public int? PageNumber { get; init; }

        /// <summary>
        /// Optional page size. When null, the handler returns the full result set.
        /// </summary>
        public int? PageSize { get; init; }
	}
}
