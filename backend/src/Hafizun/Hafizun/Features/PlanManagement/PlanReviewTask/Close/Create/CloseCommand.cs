using MediatR;

namespace Hafizun.Features.PlanManagement.PlanReviewTask.Close
{
    public class CloseCommand : IRequest<List<Guid>>
    {
        public Guid PlanId { get; init; }

        public List<int> ResolvedReviewPages { get; init; } = new();
    }
}
