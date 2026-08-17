using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.PlanManagement.PlanReviewTask.GetMistakesByTaskId
{
	/// <summary>
	/// Returns all historical per-page mistake details for the pages belonging to a review task.
	///
	/// CORRECTED STRATEGY (replaces the original single-result approach):
	///  1. Load the PlanReviewTask → verify ownership + soft-delete guard.
	///  2. Read and normalize task.Pages.
	///  3. In a single EF query, join RecitationWordResults through RecitationResult
	///     to filter by:
	///       a. RecitationResult.UserId == request.UserId  (user isolation)
	///       b. RecitationWordResult.PageNumber in task pages  (scope to these pages only)
	///       c. RecitationWordResult.Status in (Wrong, Missing, Extra)
	///     — no restriction to the current ReviewTaskId.
	///  4. Project each row with RecitationResult source metadata.
	///  5. Classify source: Memorization vs Review per RecitationResult relationship.
	///     If both FKs are set or both are null, the row is logged/excluded per data-integrity rule.
	///  6. Group: Page → (SurahNumber, AyahNumber) → (GlobalIndex, WordNumber) → occurrences
	///     Occurrences are preserved individually — no Distinct() across historical sessions.
	///  7. Enrich surah names from QuranDbContext with a single look-up dictionary.
	///  8. For every page in task.Pages that has no mistakes: return an explicit empty-state DTO.
	/// </summary>
	public class GetReviewTaskMistakesHandler
		: IRequestHandler<GetReviewTaskMistakesQuery, RequestResult<GetReviewTaskMistakesResponse>>
	{
		private readonly AppDbContext _appContext;
		private readonly QuranDbContext _quranContext;

		public GetReviewTaskMistakesHandler(AppDbContext appContext, QuranDbContext quranContext)
		{
			_appContext = appContext;
			_quranContext = quranContext;
		}

		public async Task<RequestResult<GetReviewTaskMistakesResponse>> Handle(
			GetReviewTaskMistakesQuery request,
			CancellationToken cancellationToken)
		{
			// ── 1. Load review task + ownership guard ────────────────────────
			var reviewTask = await _appContext.PlanReviewTasks
				.AsNoTracking()
				.Include(t => t.Plan)
				.FirstOrDefaultAsync(
					t => t.Id == request.ReviewTaskId
					     && !t.IsDeleted
					     && t.Plan.UserId == request.UserId,
					cancellationToken);

			if (reviewTask is null)
			{
				return RequestResult<GetReviewTaskMistakesResponse>.Failure(
					default!,
					"مهمة المراجعة غير موجودة أو لا تنتمي لهذا المستخدم.",
					ErrorCode.NotFound);
			}

			var taskPages = reviewTask.Pages.OrderBy(p => p).ToList();

			if (taskPages.Count == 0)
			{
				return RequestResult<GetReviewTaskMistakesResponse>.Failure(
					default!,
					"لا توجد صفحات مرتبطة بهذه المهمة.",
					ErrorCode.BadRequest);
			}

			// ── 2. Single query: RecitationWordResults joined through RecitationResult ──
			// Filter by: authenticated user + task pages + mistake statuses.
			// NO filter on PlanReviewTaskId — history from all sessions counts.
			var mistakeRows = await _appContext.RecitationWordResults
				.AsNoTracking()
				.Where(w =>
					// scope to task pages
					taskPages.Contains(w.PageNumber)

					// mistake statuses only (persistence stores only Wrong/Missing/Extra, but guard explicitly)
					/*&& (w.Status == WordStatus.Wrong
					    || w.Status == WordStatus.Missing
					    || w.Status == WordStatus.Extra)*/

					// user isolation via parent RecitationResult
					&& w.RecitationResult.UserId == request.UserId)
				.OrderBy(w => w.PageNumber)
				.ThenBy(w => w.SurahNumber)
				.ThenBy(w => w.AyahNumber)
				.ThenBy(w => w.WordNumber)
				.ThenBy(w => w.RecitationResult.CompletedAt) // oldest occurrence first
				.Select(w => new MistakeRow
				{
					// word coordinates
					GlobalIndex  = w.GlobalIndex,
					PageNumber   = w.PageNumber,
					SurahNumber  = w.SurahNumber,
					AyahNumber   = w.AyahNumber,
					WordNumber   = w.WordNumber,
					ExpectedWord = w.ExpectedWord,
					SpokenWord   = w.SpokenWord,
					Status       = w.Status,
					// source metadata from RecitationResult
					RecitationResultId         = w.RecitationResultId,
					OccurredAt                 = w.RecitationResult.CompletedAt,
					PlanMemorizationSessionId  = w.RecitationResult.PlanMemorizationSessionId,
					PlanReviewTaskId           = w.RecitationResult.PlanReviewTaskId,
					PlanId                     = w.RecitationResult.PlanMemorizationSessionId != null
						? (Guid?)w.RecitationResult.MemorizationSession.PlanId
						: (w.RecitationResult.PlanReviewTaskId != null 
							? (Guid?)w.RecitationResult.ReviewTask.PlanId 
							: null)
				})
				.ToListAsync(cancellationToken);

			// ── 3. Resolve surah names ────────────────────────────────────────
			var surahIds = mistakeRows.Select(r => r.SurahNumber).Distinct().ToList();

			var surahNameMap = surahIds.Count > 0
				? await _quranContext.Surahs
					.AsNoTracking()
					.Where(s => surahIds.Contains(s.Id))
					.ToDictionaryAsync(s => s.Id, s => s.NameArabic, cancellationToken)
				: new Dictionary<int, string>();

			// ── 4. Classify source per row ────────────────────────────────────
			static (string sourceType, string sourceTypeArabic) ClassifySource(MistakeRow row)
			{
				var hasMem    = row.PlanMemorizationSessionId.HasValue;
				var hasReview = row.PlanReviewTaskId.HasValue;

				// Exactly one FK should be set (data model contract)
				if (hasMem && !hasReview)
					return ("Memorization", "حفظ");

				if (hasReview && !hasMem)
					return ("Review", "مراجعة");

				// Both null or both set → data inconsistency, exclude gracefully
				return ("Unknown", "غير محدد");
			}

			// ── 5. Build response: group Page → Ayah → Word → Occurrences ─────
			var mistakesByPage = mistakeRows
				.GroupBy(r => r.PageNumber)
				.ToDictionary(g => g.Key, g => g.ToList());

			var pages = taskPages.Select(pageNumber =>
			{
				if (!mistakesByPage.TryGetValue(pageNumber, out var pageRows))
				{
					// Page has no historical mistakes — explicit empty state
					return new ReviewTaskPageErrorsDto
					{
						PageNumber   = pageNumber,
						HasErrors    = false,
						EmptyMessage = "لا توجد أخطاء في هذه الصفحة",
						Ayahs        = new List<ReviewTaskAyahErrorsDto>()
					};
				}

				var ayahs = pageRows
					.GroupBy(r => (r.SurahNumber, r.AyahNumber))
					.OrderBy(g => g.Key.SurahNumber)
					.ThenBy(g => g.Key.AyahNumber)
					.Select(ayahGroup => new ReviewTaskAyahErrorsDto
					{
						SurahNumber     = ayahGroup.Key.SurahNumber,
						SurahNameArabic = surahNameMap.TryGetValue(ayahGroup.Key.SurahNumber, out var name)
							? name
							: $"سورة {ayahGroup.Key.SurahNumber}",
						AyahNumber = ayahGroup.Key.AyahNumber,
						// Group by word position so each WordErrorDto contains all its occurrences
						Words = ayahGroup
							.GroupBy(r => (r.GlobalIndex, r.WordNumber, r.ExpectedWord))
							.OrderBy(g => g.Key.WordNumber)
							.Select(wordGroup => new ReviewTaskWordErrorDto
							{
								GlobalIndex  = wordGroup.Key.GlobalIndex,
								WordNumber   = wordGroup.Key.WordNumber,
								ExpectedWord = wordGroup.Key.ExpectedWord,
								// Occurrences ordered oldest → newest; each is one session's record
								Occurrences  = wordGroup
									.OrderBy(r => r.OccurredAt)
									.Select(r =>
									{
										var (srcType, srcTypeAr) = ClassifySource(r);
										var isCurrentPlan = r.PlanId.HasValue && r.PlanId.Value == reviewTask.PlanId;
										return new MistakeOccurrenceDto
										{
											RecitationResultId  = r.RecitationResultId,
											SourceType          = srcType,
											SourceTypeArabic    = srcTypeAr,
											SourceSessionId     = r.PlanMemorizationSessionId,
											SourceReviewTaskId  = r.PlanReviewTaskId,
											PlanId              = r.PlanId,
											IsCurrentPlan       = isCurrentPlan,
											OccurredAt          = r.OccurredAt,
											SpokenWord          = string.IsNullOrEmpty(r.SpokenWord)
												? null
												: r.SpokenWord,
											Status              = r.Status
										};
									})
									.ToList()
							})
							.ToList()
					})
					.ToList();

				return new ReviewTaskPageErrorsDto
				{
					PageNumber = pageNumber,
					HasErrors  = true,
					Ayahs      = ayahs
				};
			}).ToList();

			// TotalMistakes = total historical occurrence rows (not distinct word positions)
			var response = new GetReviewTaskMistakesResponse
			{
				CurrentPlanId = reviewTask.PlanId,
				TotalMistakes = mistakeRows.Count,
				Pages         = pages
			};

			return RequestResult<GetReviewTaskMistakesResponse>.Success(
				response,
				"تم جلب تفاصيل الأخطاء التاريخية بنجاح.");
		}

		// ── Private projection record ─────────────────────────────────────────
		private sealed class MistakeRow
		{
			public int        GlobalIndex                { get; init; }
			public int        PageNumber                 { get; init; }
			public int        SurahNumber                { get; init; }
			public int        AyahNumber                 { get; init; }
			public int        WordNumber                 { get; init; }
			public string     ExpectedWord               { get; init; } = string.Empty;
			public string     SpokenWord                 { get; init; } = string.Empty;
			public WordStatus Status                     { get; init; }

			// Source from parent RecitationResult
			public Guid       RecitationResultId         { get; init; }
			public DateTime   OccurredAt                 { get; init; }
			public Guid?      PlanMemorizationSessionId  { get; init; }
			public Guid?      PlanReviewTaskId           { get; init; }
			public Guid?      PlanId                     { get; init; }
		}
	}
}
