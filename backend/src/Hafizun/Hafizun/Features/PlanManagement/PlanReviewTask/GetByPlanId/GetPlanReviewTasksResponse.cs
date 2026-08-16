using Hafizun.Domain.Enums;
using Hafizun.Features.PlanManagement.Common;

namespace Hafizun.Features.PlanManagement.PlanReviewTask.GetByPlanId
{
    /// <summary>
    /// DTO representing a single review task for the plan-details view.
    /// </summary>
    public class GetPlanReviewTasksResponse
    {
        public Guid TaskId { get; init; }

        public int OrderIndex { get; init; }

        public ReviewType ReviewType { get; init; }

        public List<GetPlanReviewTaskPageResponse> Pages { get; init; } = new();

        public PlanItemStatus Status { get; init; }

        public DateTime? AvailableAt { get; init; }

        public DateTime? ExpireAt { get; init; }

        public DateTime? CompletedAt { get; init; }

        public double? Result { get; init; }

        /// <summary>
        /// The most recent recitation result for this task. Null if not yet attempted.
        /// </summary>
        public RecitationResultDto? RecitationResult { get; init; }

        /// <summary>
        /// AI-generated reflection / feedback report for the task. Null if not yet attempted or available.
        /// </summary>
        public SessionReportDto? Report { get; init; }
    }

    /// <summary>
    /// Represents a surah and the page numbers belonging to it in a review task.
    /// </summary>
    public class GetPlanReviewTaskPageResponse
    {
        public string SurahName { get; init; } = string.Empty;

        public List<int> PageNumbers { get; init; } = new();
    }
}
