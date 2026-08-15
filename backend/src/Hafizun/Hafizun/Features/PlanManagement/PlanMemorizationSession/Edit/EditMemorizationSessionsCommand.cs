using Hafizun.Domain.Enums;
using MediatR;

namespace Hafizun.Features.PlanManagement.PlanMemorizationSession.Edit
{
    public class EditMemorizationSessionsCommand : IRequest<EditMemorizationSessionsResponse>
    {
        public Guid PlanId { get; init; }

        public string UserId { get; init; } = string.Empty;

        public List<int> ResolvedMemorizationPages { get; init; } = new();

        public int PagesPerSession { get; init; }

        /// <summary>
        /// The user-selected memorization days for this plan.
        /// Used to compute the first new session's ExpireAt deadline after edit.
        /// </summary>
        public List<Day> MemorizationSessionDays { get; init; } = new();
    }
}