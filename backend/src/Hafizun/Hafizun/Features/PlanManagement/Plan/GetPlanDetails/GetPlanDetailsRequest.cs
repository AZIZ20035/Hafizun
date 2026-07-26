namespace Hafizun.Features.PlanManagement.Plan.GetPlanDetails
{
    /// <summary>
    /// HTTP-level request for the get-plan-details endpoint.
    /// The plan id comes from the route parameter.
    /// </summary>
    public class GetPlanDetailsRequest
    {
        public Guid PlanId { get; init; }
    }
}
