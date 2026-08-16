using Hafizun.Features.FreeRecitation.Enums;

namespace Hafizun.Features.PlanManagement.Common
{
    /// <summary>
    /// Lightweight DTO carrying the persisted recitation result for a session/review task.
    /// Null when the session has not been completed yet.
    /// </summary>
    public class RecitationResultDto
    {
        public Guid Id { get; init; }
        public double AccuracyPercentage { get; init; }
        public int TotalWords { get; init; }
        public int CorrectWords { get; init; }
        public int MistakeCount { get; init; }
        public long DurationTicks { get; init; }
        public double DurationSeconds => DurationTicks / 10_000_000.0;
        public DateTime StartedAt { get; init; }
        public DateTime CompletedAt { get; init; }
        public List<RecitationWordResultDto> WordResults { get; init; } = new();
        public SessionReportDto? Report { get; init; }
    }

    /// <summary>
    /// AI-generated reflection / feedback report for the session.
    /// </summary>
    public class SessionReportDto
    {
        public Guid Id { get; init; }
        public string Summary { get; init; } = string.Empty;
        public string? BestPracticeTimeRecommendation { get; init; }
        public string? FocusAreas { get; init; }
        public string? NextSessionAdvice { get; init; }
        public DateTime CreatedAt { get; init; }
    }

    /// <summary>
    /// Per-word evaluation result (only incorrect words are stored).
    /// </summary>
    public class RecitationWordResultDto
    {
        public int GlobalIndex { get; init; }
        public int PageNumber { get; init; }
        public int SurahNumber { get; init; }
        public int AyahNumber { get; init; }
        public int WordNumber { get; init; }
        public string ExpectedWord { get; init; } = string.Empty;
        public string SpokenWord { get; init; } = string.Empty;
        public WordStatus Status { get; init; }
    }
}
