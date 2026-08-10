using MediatR;
using System;

namespace Hafizun.Features.PlanManagement.Plan.DeletePlan
{
    public class DeletePlanCommand : IRequest<bool>
    {
        public Guid PlanId { get; init; }
        public string UserId { get; init; } = string.Empty;
    }
}
