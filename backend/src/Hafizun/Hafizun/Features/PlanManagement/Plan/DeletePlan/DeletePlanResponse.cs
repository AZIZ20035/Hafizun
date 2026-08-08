using System;

namespace Hafizun.Features.PlanManagement.Plan.DeletePlan
{
    public class DeletePlanResponse
    {
        public Guid PlanId { get; init; }
        public int DeletedSessionsCount { get; init; }
        public int DeletedReviewTasksCount { get; init; }
    }
}
