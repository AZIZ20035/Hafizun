using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Hafizun.Domain.Enums;
using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;
using Hafizun.Features.FreeRecitation.SessionStore;
using Hafizun.Features.Recitation.Services;
using Hafizun.Persistence;
using MediatR;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.LiveRecitation.StartLiveSession
{
	public class StartLiveSessionHandler
		: IRequestHandler<StartLiveSessionCommand, RequestResult<StartLiveSessionResponse>>
	{
		private readonly AppDbContext appContext;
		private readonly QuranDbContext quranContext;
		private readonly IRecitationSessionStore sessionStore;
		private readonly ICurrentUser currentUser;
		private readonly UserManager<AppUser> userManager;

		public StartLiveSessionHandler(
			AppDbContext appContext,
			QuranDbContext quranContext,
			IRecitationSessionStore sessionStore,
			ICurrentUser currentUser,
			UserManager<AppUser> userManager)
		{
			this.appContext = appContext;
			this.quranContext = quranContext;
			this.sessionStore = sessionStore;
			this.currentUser = currentUser;
			this.userManager = userManager;
		}

		public async Task<RequestResult<StartLiveSessionResponse>> Handle(
			StartLiveSessionCommand command,
			CancellationToken cancellationToken)
		{
			var userId = currentUser.UserId;
			if (userId == null)
			{
				return RequestResult<StartLiveSessionResponse>.Failure(
					default,
					"المستخدم غير مسجل الدخول.",
					ErrorCode.Unauthorized);
			}

			var user = await userManager.FindByIdAsync(userId);
			if (user == null || user.IsDeleted)
			{
				return RequestResult<StartLiveSessionResponse>.Failure(
					default,
					"لم يتم العثور على المستخدم.",
					ErrorCode.NotFound);
			}

			// Resolve the task and get pages
			List<int> pages;
			if (string.Equals(command.TaskType, "NewMemorization", StringComparison.Ordinal))
			{
				var memSession = await appContext.PlanMemorizationSessions
					.Include(s => s.Plan)
					.FirstOrDefaultAsync(
						s => s.Id == command.TaskId && s.Plan.UserId == userId,
						cancellationToken);

				if (memSession is null)
				{
					return RequestResult<StartLiveSessionResponse>.Failure(
						default,
						"لم يتم العثور على جلسة الحفظ.",
						ErrorCode.NotFound);
				}

				if (memSession.Status != PlanItemStatus.Available)
				{
					return RequestResult<StartLiveSessionResponse>.Failure(
						default,
						"جلسة الحفظ غير متاحة حالياً.",
						ErrorCode.BadRequest);
				}

				pages = memSession.Pages;
			}
			else // NearReview or FarReview
			{
				var reviewTask = await appContext.PlanReviewTasks
					.Include(t => t.Plan)
					.FirstOrDefaultAsync(
						t => t.Id == command.TaskId && t.Plan.UserId == userId,
						cancellationToken);

				if (reviewTask is null)
				{
					return RequestResult<StartLiveSessionResponse>.Failure(
						default,
						"لم يتم العثور على مهمة المراجعة.",
						ErrorCode.NotFound);
				}

				if (reviewTask.Status != PlanItemStatus.Available)
				{
					return RequestResult<StartLiveSessionResponse>.Failure(
						default,
						"مهمة المراجعة غير متاحة حالياً.",
						ErrorCode.BadRequest);
				}

				pages = reviewTask.Pages;
			}

			if (pages is null || pages.Count == 0)
			{
				return RequestResult<StartLiveSessionResponse>.Failure(
					default,
					"لا توجد صفحات محددة لهذه المهمة.",
					ErrorCode.BadRequest);
			}

			// Resolve pages → surah/ayah ranges using the Surah table
			var surahs = await quranContext.Surahs
				.AsNoTracking()
				.Where(s => pages.Any(p => p >= s.StartPage && p <= s.EndPage))
				.OrderBy(s => s.Id)
				.ToListAsync(cancellationToken);

			if (surahs.Count == 0)
			{
				return RequestResult<StartLiveSessionResponse>.Failure(
					default,
					"لم يتم العثور على سور مرتبطة بالصفحات المحددة.",
					ErrorCode.NotFound);
			}

			// Load all words across all pages by querying each surah's ayah range
			var allWords = new List<Word>();
			foreach (var surah in surahs)
			{
				// Find which pages from the task belong to this surah
				var surahPages = pages
					.Where(p => p >= surah.StartPage && p <= surah.EndPage)
					.OrderBy(p => p)
					.ToList();

				if (surahPages.Count == 0)
					continue;

				// Load all words for this surah — we'll filter by page affinity
				// Since Word doesn't have a Page column, load all words for the surah
				// and the page coverage will be handled by the full surah range
				var words = await quranContext.Words
					.AsNoTracking()
					.Where(w => w.Surah == surah.Id)
					.OrderBy(w => w.Ayah)
					.ThenBy(w => w.WordNumber)
					.ToListAsync(cancellationToken);

				allWords.AddRange(words);
			}

			if (allWords.Count == 0)
			{
				return RequestResult<StartLiveSessionResponse>.Failure(
					default,
					"لم يتم العثور على كلمات لهذه الصفحات.",
					ErrorCode.NotFound);
			}

			// Build SessionState — identical to existing StartSessionHandler
			var sessionWords = allWords
				.Select((word, index) =>
				{
					var text = word.Text ?? string.Empty;
					return new SessionWord
					{
						GlobalIndex = index,
						SurahNumber = word.Surah,
						AyahNumber = word.Ayah,
						WordNumber = word.WordNumber,
						Text = text,
						NormalizedText = ArabicNormalizer.Normalize(text)
					};
				})
				.ToList();

			var now = DateTime.UtcNow;
			var sessionId = Guid.NewGuid().ToString();
			var session = new SessionState
			{
				SessionId = sessionId,
				UserId = userId,
				Cursor = 0,
				ExpectedWords = sessionWords,
				LastTranscript = string.Empty,
				// Live recitation metadata
				LiveTaskId = command.TaskId,
				LiveTaskType = command.TaskType,
				StartedAtUtc = now
			};

			foreach (var word in session.ExpectedWords)
			{
				session.WordStatuses[word.GlobalIndex] = WordStatus.Hidden;
			}

			await sessionStore.CreateAsync(session);

			return RequestResult<StartLiveSessionResponse>.Success(
				new StartLiveSessionResponse
				{
					SessionId = session.SessionId,
					StartedAt = now,
				},
				"تم بدء جلسة التلاوة بنجاح.");
		}
	}
}
