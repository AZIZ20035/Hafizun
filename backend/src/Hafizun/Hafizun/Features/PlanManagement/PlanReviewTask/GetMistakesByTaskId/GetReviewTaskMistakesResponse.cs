using Hafizun.Features.FreeRecitation.Enums;

namespace Hafizun.Features.PlanManagement.PlanReviewTask.GetMistakesByTaskId
{
	/// <summary>
	/// Top-level response: one entry per page that belongs to the review task.
	/// Pages with no historical mistakes still appear with HasErrors=false and an empty Ayahs list
	/// so the frontend can render an explicit "لا توجد أخطاء في هذه الصفحة" empty state.
	/// <para>
	/// IMPORTANT: mistakes are sourced from ALL RecitationResults belonging to the authenticated
	/// user whose WordResults touch the current task's pages — not only the result linked to this
	/// specific review task.
	/// </para>
	/// </summary>
	public class GetReviewTaskMistakesResponse
	{
		/// <summary>
		/// The ID of the plan that the requested review task belongs to.
		/// </summary>
		public Guid CurrentPlanId { get; init; }

		/// <summary>
		/// Total number of historical mistake occurrences across all pages of the task.
		/// A single word can appear multiple times (once per session that made that mistake).
		/// </summary>
		public int TotalMistakes { get; init; }

		/// <summary>One entry per page in the review task, ordered ascending by page number.</summary>
		public List<ReviewTaskPageErrorsDto> Pages { get; init; } = new();
	}

	/// <summary>Per-page grouping of ayah errors.</summary>
	public class ReviewTaskPageErrorsDto
	{
		public int PageNumber { get; init; }

		/// <summary>True when at least one historical mistake word exists for this page.</summary>
		public bool HasErrors { get; init; }

		/// <summary>
		/// "لا توجد أخطاء في هذه الصفحة" when HasErrors is false; empty string otherwise.
		/// Lets the frontend render an empty-state message without hardcoding Arabic strings.
		/// </summary>
		public string EmptyMessage { get; init; } = string.Empty;

		/// <summary>
		/// Ayahs that contain at least one historical mistake word,
		/// ordered by SurahNumber then AyahNumber.
		/// Empty when the page has no historical mistakes.
		/// </summary>
		public List<ReviewTaskAyahErrorsDto> Ayahs { get; init; } = new();
	}

	/// <summary>Per-ayah grouping of mistake words.</summary>
	public class ReviewTaskAyahErrorsDto
	{
		public int SurahNumber { get; init; }

		/// <summary>Arabic name of the surah, resolved from QuranDbContext at query time.</summary>
		public string SurahNameArabic { get; init; } = string.Empty;

		public int AyahNumber { get; init; }

		/// <summary>
		/// Distinct word positions that have at least one historical mistake in this ayah,
		/// ordered by WordNumber ascending.
		/// Each entry contains all historical occurrences of that word being wrong.
		/// </summary>
		public List<ReviewTaskWordErrorDto> Words { get; init; } = new();
	}

	/// <summary>
	/// A distinct word position (by WordNumber / GlobalIndex) that had at least one mistake.
	/// Contains a full list of occurrences across sessions — one per session that recorded a mistake.
	/// </summary>
	public class ReviewTaskWordErrorDto
	{
		/// <summary>Session-level sequential index (matches frontend word list).</summary>
		public int GlobalIndex { get; init; }

		public int WordNumber { get; init; }

		/// <summary>The canonical expected Arabic word text.</summary>
		public string ExpectedWord { get; init; } = string.Empty;

		/// <summary>
		/// All historical occurrences of this word being wrong, ordered by OccurredAt ascending.
		/// Multiple occurrences exist when the user made the same mistake in different sessions.
		/// </summary>
		public List<MistakeOccurrenceDto> Occurrences { get; init; } = new();
	}

	/// <summary>
	/// A single historical mistake occurrence, sourced from one RecitationResult.
	/// Provides explicit source classification so the frontend can show where the mistake happened.
	/// </summary>
	public class MistakeOccurrenceDto
	{
		/// <summary>FK to the RecitationResult that recorded this mistake.</summary>
		public Guid RecitationResultId { get; init; }

		/// <summary>
		/// "Memorization" when the parent RecitationResult was a memorization session,
		/// "Review" when it was a review task.
		/// </summary>
		public string SourceType { get; init; } = string.Empty;

		/// <summary>Localized Arabic label matching SourceType.</summary>
		public string SourceTypeArabic { get; init; } = string.Empty;

		/// <summary>
		/// The PlanMemorizationSession ID when SourceType == "Memorization"; null otherwise.
		/// </summary>
		public Guid? SourceSessionId { get; init; }

		/// <summary>
		/// The PlanReviewTask ID when SourceType == "Review"; null otherwise.
		/// Note: this may differ from the requested ReviewTaskId when the page appeared in
		/// a previous review cycle.
		/// </summary>
		public Guid? SourceReviewTaskId { get; init; }

		/// <summary>
		/// The ID of the plan in which this mistake occurred.
		/// </summary>
		public Guid? PlanId { get; init; }

		/// <summary>
		/// True if this mistake occurred in the current plan of the requested review task.
		/// </summary>
		public bool IsCurrentPlan { get; init; }

		/// <summary>UTC timestamp when this recitation result was completed.</summary>
		public DateTime OccurredAt { get; init; }

		/// <summary>What the reciter actually said; null / empty when the word was missed.</summary>
		public string? SpokenWord { get; init; }

		/// <summary>WordStatus value: Wrong, Missing, or Extra.</summary>
		public WordStatus Status { get; init; }
	}
}
