using Hafizun.Domain.Enums;
using MediatR;

namespace Hafizun.Features.Plans.PlanReviewTask.Commands
{
    public class CreateReviewTaskCommand : IRequest<List<Guid>>
    {
        public Guid PlanId { get; init; }

        public List<int> ResolvedReviewPages { get; init; } = new();
    }
}
