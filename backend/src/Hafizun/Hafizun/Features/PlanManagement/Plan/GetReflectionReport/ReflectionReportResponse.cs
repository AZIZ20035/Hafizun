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
}
