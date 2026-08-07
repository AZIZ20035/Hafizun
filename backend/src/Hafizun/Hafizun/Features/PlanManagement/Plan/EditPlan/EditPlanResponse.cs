using Hafizun.Features.PlanManagement.Plan.GetPlanDetails;

namespace Hafizun.Features.PlanManagement.Plan.EditPlan
{
    /// <summary>
    /// Response returned after a plan edit is fully applied.
    /// The payload matches the plan-details shape so the frontend can reuse the same edit view model.
    /// </summary>
    public class EditPlanResponse : GetPlanDetailsResponse
    {
    }
}