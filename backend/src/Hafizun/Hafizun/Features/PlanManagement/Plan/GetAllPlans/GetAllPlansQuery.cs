using MediatR;
using Hafizun.Domain.Enums;

namespace Hafizun.Features.PlanManagement.Plan.GetAllPlans
{
    /// <summary>
    /// Query that retrieves a paginated and filtered summary list of all plans
    /// belonging to the specified authenticated user.
    /// </summary>
    public class GetAllPlansQuery : IRequest<GetAllPlansPagedResponse>
    {
        public string UserId { get; init; } = string.Empty;
        public string? Search { get; init; }
        public PlanStatus? Status { get; init; }
        public string? RemainingWeeksFilter { get; init; }
        public string? SortBy { get; init; } // e.g. "date", "remainingWeeks"
        public string? SortDirection { get; init; } // "asc", "desc"
        public int Page { get; init; } = 1;
        public int PageSize { get; init; } = 9;
    }
}
