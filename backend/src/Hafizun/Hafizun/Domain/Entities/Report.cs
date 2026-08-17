using System;

namespace Hafizun.Domain.Entities
{
    public class Report
    {
        public Guid Id { get; set; }

        public Guid PlanId { get; set; }

        public Guid? RecitationResultId { get; set; }

        public string Summary { get; set; } = string.Empty;

        public string? BestPracticeTimeRecommendation { get; set; } = string.Empty;

        public string? FocusAreas { get; set; } = string.Empty;

        public string? NextSessionAdvice { get; set; } = string.Empty;

        public DateTime CreatedAt { get; set; }

        public Plan Plan { get; set; } = null!;
        public RecitationResult? RecitationResult { get; set; }
    }
}
