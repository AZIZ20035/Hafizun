namespace Hafizun.Features.PlanManagement.PlanMemorizationSession.Edit
{
    public class EditMemorizationSessionsResponse
    {
        public int DeletedSessionCount { get; init; }

        public int CreatedSessionCount { get; init; }

        public List<Guid> CreatedSessionIds { get; init; } = new();
    }
}