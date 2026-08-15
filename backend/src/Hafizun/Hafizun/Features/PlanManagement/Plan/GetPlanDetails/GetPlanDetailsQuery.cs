using MediatR;

namespace Hafizun.Features.PlanManagement.Plan.GetPlanDetails
{
    /// <summary>
    /// Query that loads the basic Plan record for a specific plan
    /// belonging to the specified authenticated user.
    /// Ownership is enforced here: only the owning user's plan is returned.
    /// </summary>
    public class GetPlanDetailsQuery : IRequest<GetPlanDetailsBasicResult?>
    {
        public Guid PlanId { get; init; }

        public string UserId { get; init; } = string.Empty;
    }

    /// <summary>
    /// Internal carrier for the basic plan fields loaded by <see cref="GetPlanDetailsHandler"/>.
    /// Not exposed directly to the HTTP layer.
    /// </summary>
    public class GetPlanDetailsBasicResult
    {
        public Guid PlanId { get; init; }

        public string PlanName { get; init; } = string.Empty;

        public Domain.Enums.PlanStatus Status { get; init; }

        public int ConsecutiveAbsenceBalance { get; init; }

        public DateTime CreatedAt { get; init; }

        public DateTime NextGenerationDate { get; init; }

        public DateTime UpdatedAt { get; init; }

        public List<Domain.Enums.Day> MemorizationSessionDays { get; init; } = new();

        public int PagesCountPerSession { get; init; }

        public List<int> MemorizationPageNumbers { get; init; } = new();

        public List<int> ReviewPageNumbers { get; init; } = new();
    }
}
