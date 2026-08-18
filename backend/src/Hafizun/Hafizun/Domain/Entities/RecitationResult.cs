using Hafizun.Domain.Enums;

namespace Hafizun.Domain.Entities
{
	/// <summary>
	/// Aggregate session analytics for a live recitation session,
	/// linked to either a memorization session or a review task.
	/// </summary>
	public class RecitationResult
	{
		public Guid Id { get; set; }
		public string UserId { get; set; } = string.Empty;

		// Polymorphic link — exactly one will be set
		public Guid? PlanMemorizationSessionId { get; set; }
		public Guid? PlanReviewTaskId { get; set; }
		public Guid? ReportId { get; set; }

		public double AccuracyPercentage { get; set; }
		public int TotalWords { get; set; }
		public int CorrectWords { get; set; }
		public int MistakeCount { get; set; }
		public long DurationTicks { get; set; }

		public DateTime StartedAt { get; set; }
		public DateTime CompletedAt { get; set; }

		// Navigation
		public PlanMemorizationSession? MemorizationSession { get; set; }
		public PlanReviewTask? ReviewTask { get; set; }
		public Report? Report { get; set; }
		public AppUser User { get; set; } = null!;
		public ICollection<RecitationWordResult> WordResults { get; set; } = new List<RecitationWordResult>();
	}
}
