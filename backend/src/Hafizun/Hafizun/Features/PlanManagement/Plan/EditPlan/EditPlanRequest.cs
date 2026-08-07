using Hafizun.Domain.Enums;

namespace Hafizun.Features.PlanManagement.Plan.EditPlan
{
    /// <summary>
    /// HTTP request body DTO for editing a plan.
    /// Mirrors the create-plan shape so the frontend can reuse the same form model.
    /// </summary>
    public class EditPlanRequest
    {
        public string PlanName { get; init; } = string.Empty;

        public List<Day> MemorizationSessionDays { get; init; } = new();

        public int PagesCountPerSession { get; init; }

        public List<int> MemorizationSurahIds { get; init; } = new();
        public List<int> MemorizationJuzNumbers { get; init; } = new();
        public List<PageRangeInput> MemorizationPageRanges { get; init; } = new();

        public List<int> ReviewSurahIds { get; init; } = new();
        public List<int> ReviewJuzNumbers { get; init; } = new();
        public List<PageRangeInput> ReviewPageRanges { get; init; } = new();
    }
}