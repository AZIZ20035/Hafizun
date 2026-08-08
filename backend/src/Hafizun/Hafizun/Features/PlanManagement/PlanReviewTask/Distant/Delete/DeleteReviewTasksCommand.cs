using MediatR;
using System;

namespace Hafizun.Features.PlanManagement.PlanReviewTask.Distant.Delete
{
    public class DeleteReviewTasksCommand : IRequest<int>
    {
        public Guid PlanId { get; init; }
        public string UserId { get; init; } = string.Empty;
    }
}
