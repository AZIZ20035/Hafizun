using Hafizun.Domain.Enums;
using MediatR;

namespace Hafizun.Features.PlanManagement.PlanReviewTask.Distant.Commands
{
    public class CreateReviewTaskCommand : IRequest<List<Guid>>
    {
        public Guid PlanId { get; init; }

        public List<int> ResolvedReviewPages { get; init; } = new();
    }
}
