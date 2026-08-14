using System;

namespace Hafizun.Features.PlanManagement.Session.Queries
{
    public class SessionHistoryDto
    {
        public Guid Id { get; init; }
        public DateTime CompletedAt { get; init; }
        public string SurahAyahs { get; init; } = string.Empty;
        public double AccuracyPercentage { get; init; }
        public long DurationTicks { get; init; }
        public double DurationSeconds => DurationTicks / 10_000_000.0;
        public string Type { get; init; } = string.Empty;
	}
}
