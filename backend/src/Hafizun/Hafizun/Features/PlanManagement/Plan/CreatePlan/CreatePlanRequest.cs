using Hafizun.Domain.Enums;

namespace Hafizun.Features.PlanManagement.Plan.CreatePlan
{
    /// <summary>
    /// HTTP request body DTO for creating a plan.
    /// Separates the raw HTTP contract from the MediatR command.
    /// </summary>
    public class CreatePlanRequest
    {
        public string PlanName { get; init; } = string.Empty;

        public List<Day> MemorizationSessionDays { get; init; } = new();

        public int PagesCountPerSession { get; init; }

        // Memorization input
        public List<int> MemorizationSurahIds { get; init; } = new();
        public List<int> MemorizationJuzNumbers { get; init; } = new();
        public List<PageRangeInput> MemorizationPageRanges { get; init; } = new();

        // Review input
        public List<int> ReviewSurahIds { get; init; } = new();
        public List<int> ReviewJuzNumbers { get; init; } = new();
        public List<PageRangeInput> ReviewPageRanges { get; init; } = new();
    }
}
