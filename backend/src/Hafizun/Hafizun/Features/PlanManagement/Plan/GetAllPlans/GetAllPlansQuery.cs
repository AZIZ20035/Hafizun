using MediatR;

namespace Hafizun.Features.PlanManagement.Plan.GetAllPlans
{
    /// <summary>
    /// Query that retrieves a lightweight summary list of all plans
    /// belonging to the specified authenticated user.
    /// </summary>
    public class GetAllPlansQuery : IRequest<List<GetAllPlansResponse>>
    {
        public string UserId { get; init; } = string.Empty;
    }
}
