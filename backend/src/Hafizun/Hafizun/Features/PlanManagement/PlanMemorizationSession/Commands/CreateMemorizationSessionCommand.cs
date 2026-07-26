using MediatR;

namespace Hafizun.Features.PlanManagement.PlanMemorizationSession.Commands
{

    public class CreateMemorizationSessionCommand : IRequest<List<Guid>>
    {
        public Guid PlanId { get; init; }

        public List<int> ResolvedMemorizationPages { get; init; } = new();

        public int PagesPerSession { get; init; }
    }
}
