using Hafizun.Domain.Enums;

namespace Hafizun.Features.PlanManagement.Plan.CreatePlan
{
    /// <summary>
    /// Response returned after a plan is fully created (plan + sessions + review tasks).
    /// </summary>
    public class CreatePlanResponse
    {
        public Guid PlanId { get; init; }
        public int SessionCount { get; init; }
        public int ReviewTaskCount { get; init; }
        public List<Day> MemorizationSessionDays { get; init; } = new();
    }
}
