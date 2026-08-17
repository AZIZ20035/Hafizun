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
		private readonly ImlaeiDbContext imlaeiContext;
		private readonly IRecitationSessionStore sessionStore;
		private readonly ICurrentUser currentUser;
		private readonly UserManager<AppUser> userManager;
		private readonly IEgyptDateTimeHelper egyptDateTime;

		public StartLiveSessionHandler(
			AppDbContext appContext,
			QuranDbContext quranContext,
			ImlaeiDbContext imlaeiContext,
			IRecitationSessionStore sessionStore,
			ICurrentUser currentUser,
			UserManager<AppUser> userManager,
			IEgyptDateTimeHelper egyptDateTime)
		{
			this.appContext = appContext;
			this.quranContext = quranContext;
			this.imlaeiContext = imlaeiContext;
			this.sessionStore = sessionStore;
			this.currentUser = currentUser;
			this.userManager = userManager;
			this.egyptDateTime = egyptDateTime;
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

				// Closed plan: memorization sessions cannot be started
				if (memSession.Plan.Status == Hafizun.Domain.Enums.PlanStatus.Closed)
				{
					return RequestResult<StartLiveSessionResponse>.Failure(
						default,
						"لا يمكن بدء جلسة في خطة مغلقة.",
						ErrorCode.BadRequest);
				}

				if (memSession.Status != PlanItemStatus.Available)
				{
					return RequestResult<StartLiveSessionResponse>.Failure(
						default,
						"جلسة الحفظ غير متاحة حالياً.",
						ErrorCode.BadRequest);
				}

				// ── Initial/retry window availability check ────────────────────────────
				var nowUtc = egyptDateTime.UtcNow();
				var nowEgypt = egyptDateTime.NowEgyptDate();

				if (memSession.IsFirstAttemptWindow)
				{
					// Initial attempt: recitation can only start on the ExpireAt Egypt local day.
					if (memSession.ExpireAt.HasValue)
					{
						var expireEgyptDate = egyptDateTime.ToEgyptDate(memSession.ExpireAt.Value);

						if (nowEgypt < expireEgyptDate)
						{
							// Before the scheduled day — reject with a clear Arabic message.
							return RequestResult<StartLiveSessionResponse>.Failure(
								default,
								"يُتاح التسميع لهذه الجلسة في يوم موعدها المحدد.",
								ErrorCode.BadRequest);
						}

						// this is for more sure
						if (nowUtc > memSession.ExpireAt.Value)
						{
							// After the expiry time — the background job is responsible for rescheduling.
							// We do NOT start an overdue initial session.
							return RequestResult<StartLiveSessionResponse>.Failure(
								default,
								"انتهى وقت هذه الجلسة. سيتم جدولتها من جديد تلقائياً.",
								ErrorCode.BadRequest);
						}

						// nowEgypt == expireEgyptDate and nowUtc <= ExpireAt — allowed.
					}
					// If ExpireAt is null (legacy session with IsFirstAttemptWindow true — unusual),
					// fall through and allow start to avoid blocking legacy users.
				}
				else
				{
					// Retry/recovery window: allowed whenever AvailableAt <= now <= ExpireAt.
					if (memSession.ExpireAt.HasValue && nowUtc > memSession.ExpireAt.Value)
					{
						return RequestResult<StartLiveSessionResponse>.Failure(
							default,
							"انتهى وقت هذه الجلسة. سيتم جدولتها من جديد تلقائياً.",
							ErrorCode.BadRequest);
					}
					if (memSession.AvailableAt.HasValue && nowUtc < memSession.AvailableAt.Value)
					{
						return RequestResult<StartLiveSessionResponse>.Failure(
							default,
							"جلسة الحفظ غير متاحة بعد.",
							ErrorCode.BadRequest);
					}
					// Both null (legacy row) — allow start.
				}

				pages = memSession.Pages;
			}
			else // NearReview or FarReview
			{
				var reviewTask = await appContext.PlanReviewTasks
					.Include(t => t.Plan)
					.FirstOrDefaultAsync(
						t => t.Id == command.TaskId && t.Plan.UserId == userId && !t.IsDeleted,
						cancellationToken);

				if (reviewTask is null)
				{
					return RequestResult<StartLiveSessionResponse>.Failure(
						default,
						"لم يتم العثور على مهمة المراجعة.",
						ErrorCode.NotFound);
				}

				// Closed plan: review tasks cannot be started
				if (reviewTask.Plan.Status == PlanStatus.Closed)
				{
					return RequestResult<StartLiveSessionResponse>.Failure(
						default,
						"لا يمكن بدء جلسة في خطة مغلقة.",
						ErrorCode.BadRequest);
				}

				bool isAvailable = false;
                if (reviewTask.Status == PlanItemStatus.Available)
                {
                    isAvailable = true;
                }
                else if (reviewTask.Status == PlanItemStatus.Locked)
                {
                    var nowEgypt = egyptDateTime.NowEgyptDate();
                    bool isAfterOrOnAvailable = !reviewTask.AvailableAt.HasValue ||
                                                nowEgypt >= egyptDateTime.ToEgyptDate(reviewTask.AvailableAt.Value);
                    bool isBeforeOrOnExpire = !reviewTask.ExpireAt.HasValue ||
                                              nowEgypt <= egyptDateTime.ToEgyptDate(reviewTask.ExpireAt.Value);

                    if (isAfterOrOnAvailable && isBeforeOrOnExpire)
                    {
                        isAvailable = true;
                    }
                }

                if (!isAvailable)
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

			// ── Resolve pages → word ranges using page_metadata ──
			var sortedPages = pages.OrderBy(p => p).ToList();

			var pageMetas = await quranContext.PageMetadata
				.AsNoTracking()
				.Where(pm => sortedPages.Contains(pm.PageNumber))
				.OrderBy(pm => pm.PageNumber)
				.ToListAsync(cancellationToken);

			if (pageMetas.Count == 0)
			{
				return RequestResult<StartLiveSessionResponse>.Failure(
					default,
					"لم يتم العثور على بيانات الصفحات المحددة.",
					ErrorCode.NotFound);
			}

			// For each page, determine the word ID range:
			//   Start = page.FirstWordId
			//   End   = (next page's FirstWordId - 1), or use page.LastWordId, or load until end of DB
			// We pre-fetch the "next page" metadata for boundary calculation.
			var maxPageInTask = sortedPages.Max();
			var nextPageMeta = await quranContext.PageMetadata
				.AsNoTracking()
				.Where(pm => pm.PageNumber == maxPageInTask + 1)
				.FirstOrDefaultAsync(cancellationToken);

			var sessionWords = new List<SessionWord>();
			int globalIndex = 0;

			for (int i = 0; i < pageMetas.Count; i++)
			{
				var current = pageMetas[i];
				int firstWordId = current.FirstWordId;
				int lastWordId;

				if (current.LastWordId.HasValue && current.LastWordId.Value > 0)
				{
					// last_word_id is explicitly set
					lastWordId = current.LastWordId.Value;
				}
				else if (i + 1 < pageMetas.Count)
				{
					// Use next page in our task list
					lastWordId = pageMetas[i + 1].FirstWordId - 1;
				}
				else if (nextPageMeta is not null)
				{
					// Last page in task but not last page in Quran
					lastWordId = nextPageMeta.FirstWordId - 1;
				}
				else
				{
					// Last page of the entire Quran — load all remaining words
					lastWordId = int.MaxValue;
				}

				var words = await quranContext.Words
					.AsNoTracking()
					.Where(w => w.Id >= firstWordId && w.Id <= lastWordId)
					.OrderBy(w => w.Id)
					.ToListAsync(cancellationToken);

				var imlaeiWords = await imlaeiContext.Words
					.AsNoTracking()
					.Where(w => w.Id >= firstWordId && w.Id <= lastWordId)
					.ToDictionaryAsync(w => w.Id, cancellationToken);

				foreach (var word in words)
				{
					var text = word.Text ?? string.Empty;
					var imlaeiText = imlaeiWords.TryGetValue(word.Id, out var iw) && !string.IsNullOrWhiteSpace(iw.Text)
						? iw.Text
						: text;
					sessionWords.Add(new SessionWord
					{
						GlobalIndex = globalIndex++,
						PageNumber = current.PageNumber,
						SurahNumber = word.Surah,
						AyahNumber = word.Ayah,
						WordNumber = word.WordNumber,
						Text = text,
						ImlaeiText = imlaeiText,
						NormalizedText = ArabicNormalizer.Normalize(imlaeiText)
					});
				}
			}

			if (sessionWords.Count == 0)
			{
				return RequestResult<StartLiveSessionResponse>.Failure(
					default,
					"لم يتم العثور على كلمات لهذه الصفحات.",
					ErrorCode.NotFound);
			}

			var now = egyptDateTime.UtcNow();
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

			// Compute exact surah/ayah ranges from loaded words for frontend alignment
			var surahRanges = sessionWords
				.GroupBy(w => w.SurahNumber)
				.OrderBy(g => g.Key)
				.Select(g => new LiveSessionSurahRange
				{
					SurahNumber = g.Key,
					StartAyah = g.Min(w => w.AyahNumber),
					EndAyah = g.Max(w => w.AyahNumber)
				})
				.ToList();

			return RequestResult<StartLiveSessionResponse>.Success(
				new StartLiveSessionResponse
				{
					SessionId = session.SessionId,
					StartedAt = now,
					SurahRanges = surahRanges,
					Words = sessionWords
				},
				"تم بدء جلسة التلاوة بنجاح.");
		}
	}
}
