using MediatR;

namespace Hafizun.Features.PlanManagement.PlanMemorizationSession.Edit
{
    public class EditMemorizationSessionsCommand : IRequest<EditMemorizationSessionsResponse>
    {
        public Guid PlanId { get; init; }

        public string UserId { get; init; } = string.Empty;

        public List<int> ResolvedMemorizationPages { get; init; } = new();

        public int PagesPerSession { get; init; }
    }
}