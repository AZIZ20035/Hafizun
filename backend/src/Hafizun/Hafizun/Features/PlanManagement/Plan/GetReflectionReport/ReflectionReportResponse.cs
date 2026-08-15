using System;
using System.Collections.Generic;

namespace Hafizun.Features.PlanManagement.Plan.GetReflectionReport
{
    public sealed class ReflectionReportResponse
    {
        public ReportDto? CurrentReport { get; init; }

        public ReportDto? PreviousReport { get; init; }

        public IReadOnlyList<SessionAccuracyDto> SessionAccuracies { get; init; } = [];

        public IReadOnlyList<SessionAccuracyDto> RevisionAccuracies { get; init; } = [];

        /// <summary>
        /// AI-generated weekly report for this plan.
        /// Null when the AI service is unavailable or no data exists yet.
        /// </summary>
        public WeeklyReportDto? WeeklyReport { get; init; }
    }

    public sealed class ReportDto
    {
        public Guid Id { get; init; }

        public string Summary { get; init; } = string.Empty;

        public string? BestPracticeTimeRecommendation { get; init; }

        public string? FocusAreas { get; init; }

        public string? NextSessionAdvice { get; init; }

        public DateTime CreatedAt { get; init; }
    }

    public sealed class SessionAccuracyDto
    {
        public DateTime Date { get; init; }

        public decimal Accuracy { get; init; }
    }

    /// <summary>
    /// Represents a cached AI-generated weekly report stored in the <c>GeneralReports</c> table.
    /// Expires one week after creation; a new one is auto-generated on the next request.
    /// </summary>
    public sealed class WeeklyReportDto
    {
        public Guid Id { get; init; }

        public string Summary { get; init; } = string.Empty;

        public string? BestPracticeTimeRecommendation { get; init; }

        public string? Strengths { get; init; }

        public string? FocusAreas { get; init; }

        /// <summary>Advice for the coming week (stored in <c>NextSessionAdvice</c> column).</summary>
        public string? NextWeekAdvice { get; init; }

        public DateTime CreatedAt { get; init; }

        public DateTime ExpireAt { get; init; }
    }
}

