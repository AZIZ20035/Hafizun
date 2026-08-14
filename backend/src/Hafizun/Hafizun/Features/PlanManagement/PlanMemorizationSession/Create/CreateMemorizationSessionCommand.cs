using Hafizun.Domain.Enums;
using MediatR;

namespace Hafizun.Features.PlanManagement.PlanMemorizationSession.Create
{

    public class CreateMemorizationSessionCommand : IRequest<List<Guid>>
    {
        public Guid PlanId { get; init; }

        public List<int> ResolvedMemorizationPages { get; init; } = new();

        public int PagesPerSession { get; init; }

        /// <summary>
        /// The user-selected memorization days for this plan.
        /// Used to compute the first session's ExpireAt deadline.
        /// </summary>
        public List<Day> MemorizationSessionDays { get; init; } = new();
    }
}
