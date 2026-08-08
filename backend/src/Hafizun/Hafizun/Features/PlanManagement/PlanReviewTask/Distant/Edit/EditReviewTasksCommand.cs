using MediatR;

namespace Hafizun.Features.PlanManagement.PlanReviewTask.Distant.Edit
{
    public class EditReviewTasksCommand : IRequest<EditReviewTasksResponse>
    {
        public Guid PlanId { get; init; }

        public string UserId { get; init; } = string.Empty;

        public List<int> ResolvedReviewPages { get; init; } = new();
    }
}