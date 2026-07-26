using Hafizun.Domain.Enums;
using MediatR;

namespace Hafizun.Features.PlanManagement.Plan.CreatePlan
{
  
    public class CreatePlanCommand : IRequest<CreatePlanResult>
    {
        public string UserId { get; init; } = string.Empty;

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


    public class PageRangeInput
    {
        public int FromPage { get; init; }
        public int ToPage { get; init; }
    }

    public class CreatePlanResult
    {
        public Guid PlanId { get; init; }
        public List<int> ResolvedMemorizationPages { get; init; } = new();
        public List<int> ResolvedReviewPages { get; init; } = new();
        public int PagesPerSession { get; init; }

        public List<Day> MemorizationSessionDays { get; init; } = new();
    }
}
