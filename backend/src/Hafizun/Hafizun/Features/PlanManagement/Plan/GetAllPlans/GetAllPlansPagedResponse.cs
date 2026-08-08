using System.Collections.Generic;

namespace Hafizun.Features.PlanManagement.Plan.GetAllPlans
{
    /// <summary>
    /// Paginated envelope for plans listing.
    /// </summary>
    public class GetAllPlansPagedResponse
    {
        public List<GetAllPlansResponse> Items { get; init; } = new();
        public int TotalCount { get; init; }
        public int Page { get; init; }
        public int PageSize { get; init; }
        public int TotalPages { get; init; }
    }
}
