using System.Text;
using System.Text.Json;
using Hafizun.Common.Constants;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Hafizun.Domain.Enums;
using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;
using Hafizun.Features.FreeRecitation.SessionStore;
using Hafizun.Features.Recitation.Services;
using Hafizun.Features.Recitation.Stores;
using Hafizun.Persistence;
using MediatR;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Hafizun.Features.LiveRecitation.EndLiveSession
{
	public class EndLiveSessionHandler
		: IRequestHandler<EndLiveSessionCommand, RequestResult<EndLiveSessionResponse>>
	{
		private readonly ICurrentUser currentUser;
		private readonly UserManager<AppUser> userManager;
		private readonly IRecitationSessionStore sessionStore;
		private readonly IRecitationStreamingService streamingService;
		private readonly IStreamingConnectionStore connectionStore;
		private readonly AppDbContext appContext;
		private readonly QuranDbContext quranContext;
		private readonly ILogger<EndLiveSessionHandler> logger;
		private readonly IEgyptDateTimeHelper egyptDateTime;

		public EndLiveSessionHandler(
			ICurrentUser currentUser,
			UserManager<AppUser> userManager,
			IRecitationSessionStore sessionStore,
			IRecitationStreamingService streamingService,
			IStreamingConnectionStore connectionStore,
			AppDbContext appContext,
			QuranDbContext quranContext,
			ILogger<EndLiveSessionHandler> logger,
			IEgyptDateTimeHelper egyptDateTime)
		{
			this.currentUser = currentUser;
			this.userManager = userManager;
			this.sessionStore = sessionStore;
			this.streamingService = streamingService;
			this.connectionStore = connectionStore;
			this.appContext = appContext;
			this.quranContext = quranContext;
			this.logger = logger;
			this.egyptDateTime = egyptDateTime;
		}

		public async Task<RequestResult<EndLiveSessionResponse>> Handle(
			EndLiveSessionCommand command,
			CancellationToken cancellationToken)
		{
			var userId = currentUser.UserId;
			if (userId == null)
			{
				return RequestResult<EndLiveSessionResponse>.Failure(
					default,
					"المستخدم غير مسجل الدخول.",
					ErrorCode.Unauthorized);
			}

			var user = await userManager.FindByIdAsync(userId);
			if (user == null || user.IsDeleted)
			{
				return RequestResult<EndLiveSessionResponse>.Failure(
					default,
					"لم يتم العثور على المستخدم.",
					ErrorCode.NotFound);
			}

			var session = await sessionStore.GetAsync(command.SessionId);
			if (session is null)
			{
				if (command.IsAborted)
				{
					await streamingService.StopStreamingAsync(command.SessionId, cancellationToken);
					await connectionStore.RemoveBySessionIdAsync(command.SessionId);

					return RequestResult<EndLiveSessionResponse>.Success(
						new EndLiveSessionResponse
						{
							SessionId = command.SessionId,
							AccuracyPercentage = 0,
							TotalWords = 0,
							CorrectWords = 0,
							MistakeCount = 0,
							DurationSeconds = 0
						},
						"تم إلغاء الجلسة بنجاح.");
				}

				return RequestResult<EndLiveSessionResponse>.Failure(
					default,
					"الجلسة غير موجودة.",
					ErrorCode.NotFound);
			}

			if (!string.Equals(session.UserId, userId, StringComparison.Ordinal))
			{
				return RequestResult<EndLiveSessionResponse>.Failure(
					default,
					"غير مسموح بإنهاء هذه الجلسة.",
					ErrorCode.Forbidden);
			}

			// Verify this is a live session
			if (session.LiveTaskId is null || string.IsNullOrEmpty(session.LiveTaskType))
			{
				return RequestResult<EndLiveSessionResponse>.Failure(
					default,
					"هذه ليست جلسة تلاوة حية.",
					ErrorCode.BadRequest);
			}

			// ── Cleanup (same as existing EndSessionHandler) ──
			await streamingService.StopStreamingAsync(command.SessionId, cancellationToken);
			await connectionStore.RemoveBySessionIdAsync(command.SessionId);
			await sessionStore.RemoveAsync(command.SessionId);

			if (command.IsAborted)
			{
				return RequestResult<EndLiveSessionResponse>.Success(
					new EndLiveSessionResponse
					{
						SessionId = session.SessionId,
						AccuracyPercentage = 0,
						TotalWords = 0,
						CorrectWords = 0,
						MistakeCount = 0,
						DurationSeconds = 0
					},
					"تم إلغاء الجلسة بنجاح.");
			}

			// ── Compute analytics from session state ──
			var now = DateTime.UtcNow;
			var duration = command.DurationSeconds.HasValue && command.DurationSeconds.Value >= 0
				? TimeSpan.FromSeconds(command.DurationSeconds.Value)
				: (now - session.StartedAtUtc);

			int totalWords = 0;
			int correctWords = 0;
			int mistakeCount = 0;

			var wordResults = new List<RecitationWordResult>();
			var wordsNeedingAttention = new List<WordAttentionItemDto>();

			foreach (var expectedWord in session.ExpectedWords)
			{
				// Skip end-ayah markers and non-recitable structural markers so they are not counted in total words or accuracy
				if (IsNonRecitable(expectedWord))
					continue;

				totalWords++;

				var status = session.WordStatuses.TryGetValue(expectedWord.GlobalIndex, out var ws)
					? ws
					: WordStatus.Hidden;

				if (status == WordStatus.Correct)
				{
					correctWords++;
				}
				else if (status is WordStatus.Wrong or WordStatus.Missing or WordStatus.Extra)
				{
					mistakeCount++;

					string spoken = session.SpokenWords.TryGetValue(expectedWord.GlobalIndex, out var sw) ? sw : string.Empty;

					// Only store incorrect words to reduce storage
					wordResults.Add(new RecitationWordResult
					{
						Id = Guid.NewGuid(),
						GlobalIndex = expectedWord.GlobalIndex,
						PageNumber = expectedWord.PageNumber,
						SurahNumber = expectedWord.SurahNumber,
						AyahNumber = expectedWord.AyahNumber,
						WordNumber = expectedWord.WordNumber,
						ExpectedWord = expectedWord.Text,
						SpokenWord = spoken,
						Status = status
					});

					string reason = status switch
					{
						WordStatus.Wrong => "خطأ في النطق",
						WordStatus.Missing => "كلمة محذوفة لم تُقرأ",
						WordStatus.Extra => "زيادة في التلاوة",
						_ => "تنبيه خطأ"
					};

					wordsNeedingAttention.Add(new WordAttentionItemDto
					{
						WordIndex = expectedWord.GlobalIndex,
						PageNumber = expectedWord.PageNumber,
						SurahId = expectedWord.SurahNumber,
						AyahNumber = expectedWord.AyahNumber,
						ExpectedWord = expectedWord.Text,
						SpokenWord = string.IsNullOrEmpty(spoken) ? null : spoken,
						Reason = reason
					});
				}
			}

			double accuracy = totalWords > 0
				? Math.Round((double)correctWords / totalWords * 100, 2)
				: 0;

			// ── Resolve Surah names & Surah ranges ──
			var surahNumbers = session.ExpectedWords
				.Select(w => w.SurahNumber)
				.Distinct()
				.ToList();

			var surahMap = await quranContext.Surahs
				.AsNoTracking()
				.Where(s => surahNumbers.Contains(s.Id))
				.ToDictionaryAsync(s => s.Id, s => !string.IsNullOrWhiteSpace(s.NameArabic) ? s.NameArabic : s.Name, cancellationToken);

			var surahRanges = session.ExpectedWords
				.GroupBy(w => w.SurahNumber)
				.Select(g => new SurahRangeDto
				{
					SurahNumber = g.Key,
					SurahName = surahMap.TryGetValue(g.Key, out var name) ? name : $"سورة {g.Key}",
					StartAyah = g.Min(w => w.AyahNumber),
					EndAyah = g.Max(w => w.AyahNumber)
				})
				.ToList();

			bool isMultiSurah = surahRanges.Count > 1;
			int topSurahId = surahRanges.FirstOrDefault()?.SurahNumber ?? 0;
			string topSurahName = surahRanges.FirstOrDefault()?.SurahName ?? string.Empty;
			int topStartAyah = surahRanges.FirstOrDefault()?.StartAyah ?? 0;
			int topEndAyah = surahRanges.LastOrDefault()?.EndAyah ?? 0;

			var lastReadWord = session.ExpectedWords
				.Where(w => session.WordStatuses.TryGetValue(w.GlobalIndex, out var s) && s != WordStatus.Hidden)
				.LastOrDefault();

			int? lastReadAyah = lastReadWord?.AyahNumber;
			int? lastReadSurahId = lastReadWord?.SurahNumber;
			string? lastReadSurahName = lastReadSurahId.HasValue && surahMap.TryGetValue(lastReadSurahId.Value, out var lName)
				? lName
				: (lastReadSurahId.HasValue ? $"سورة {lastReadSurahId.Value}" : null);

			// ── Persist RecitationResult ──
			var recitationResult = new RecitationResult
			{
				Id = Guid.NewGuid(),
				UserId = userId,
				AccuracyPercentage = accuracy,
				TotalWords = totalWords,
				CorrectWords = correctWords,
				MistakeCount = mistakeCount,
				DurationTicks = duration.Ticks,
				StartedAt = session.StartedAtUtc,
				CompletedAt = now,
				WordResults = wordResults
			};

			// Link to the correct plan task
			if (string.Equals(session.LiveTaskType, "NewMemorization", StringComparison.Ordinal))
			{
				recitationResult.PlanMemorizationSessionId = session.LiveTaskId;
			}
			else
			{
				recitationResult.PlanReviewTaskId = session.LiveTaskId;
			}

			appContext.RecitationResults.Add(recitationResult);

			var isMemorization = string.Equals(session.LiveTaskType, "NewMemorization", StringComparison.Ordinal);
			Guid? planId = null;
			List<int> sessionPages = new();

			// ── Apply memorization session scheduling rules ──
			if (isMemorization)
			{
				var memInfo = await ApplyMemorizationSessionCompletionRulesAsync(
					session.LiveTaskId!.Value,
					accuracy,
					now,
					cancellationToken);

				if (memInfo.HasValue)
				{
					planId = memInfo.Value.PlanId;
					sessionPages = memInfo.Value.Pages;
				}
			}
			else
			{
				// Review tasks: always mark as Completed unconditionally (existing behavior)
				var reviewTask = await appContext.PlanReviewTasks
					.FirstOrDefaultAsync(t => t.Id == session.LiveTaskId, cancellationToken);

				if (reviewTask is not null)
				{
					reviewTask.Status = PlanItemStatus.Completed;
					reviewTask.CompletedAt = now;
					reviewTask.Result = accuracy;
					planId = reviewTask.PlanId;
					sessionPages = reviewTask.Pages ?? new List<int>();
				}
			}

			await appContext.SaveChangesAsync(cancellationToken);

			return RequestResult<EndLiveSessionResponse>.Success(
				new EndLiveSessionResponse
				{
					SessionId = session.SessionId,
					SurahId = topSurahId,
					SurahName = topSurahName,
					StartAyah = topStartAyah,
					EndAyah = topEndAyah,
					LastReadAyah = lastReadAyah,
					LastReadSurahName = lastReadSurahName,
					LastReadSurahId = lastReadSurahId,
					IsMultiSurah = isMultiSurah,
					SurahRanges = surahRanges,
					AccuracyPercentage = accuracy,
					DurationSeconds = Math.Round(duration.TotalSeconds, 1),
					TotalWords = totalWords,
					CorrectWords = correctWords,
					MistakeCount = mistakeCount,
					IsMemorizationSession = isMemorization,
					PlanId = planId,
					RecitationResultId = recitationResult.Id,
					Pages = sessionPages,
					AiCoachComments = new List<AiCoachCommentDto>(),
					WordsNeedingAttention = wordsNeedingAttention
				},
				"تم إنهاء الجلسة وحفظ الإنجاز بنجاح.");
		}

		/// <summary>
		/// Applies the memorization session scheduling business rules after a live session ends.
		///
		/// Accuracy >= 90 (PassThreshold):
		///   - Marks the session Completed.
		///   - Recovers absence balance by +1 (never positive).
		///   - Unlocks exactly one next Locked session and sets its ExpireAt.
		///
		/// Accuracy &lt; 90 (failed attempt):
		///   - Keeps the session Available.
		///   - Moves the session's ExpireAt to the next selected day strictly after today.
		///   - Does NOT change the absence balance.
		///   - Does NOT unlock the next session.
		///
		/// Closed plan:
		///   - Does nothing (the plan is already closed; StartLiveSession should prevent this case).
		///
		/// Idempotency: the session must be Available at the time of this call; if it is already
		/// Completed (duplicate request), this method returns without making changes.
		/// </summary>
		private async Task<(Guid PlanId, List<int> Pages)?> ApplyMemorizationSessionCompletionRulesAsync(
			Guid memSessionId,
			double accuracy,
			DateTime nowUtc,
			CancellationToken cancellationToken)
		{
			var memSession = await appContext.PlanMemorizationSessions
				.Include(s => s.Plan)
				.FirstOrDefaultAsync(s => s.Id == memSessionId && !s.IsDeleted, cancellationToken);

			if (memSession is null)
			{
				logger.LogWarning("EndLiveSession: memorization session {SessionId} not found or deleted; skipping scheduling rules.", memSessionId);
				return null;
			}

			var plan = memSession.Plan;
			var sessionInfo = (plan.Id, memSession.Pages ?? new List<int>());

			// Idempotency guard: already completed (duplicate end-session request)
			if (memSession.Status == PlanItemStatus.Completed)
			{
				logger.LogWarning("EndLiveSession: memorization session {SessionId} is already Completed; skipping duplicate processing.", memSessionId);
				return sessionInfo;
			}

			// Closed plan guard: do not modify closed plan sessions
			if (plan.Status == PlanStatus.Closed)
			{
				logger.LogWarning("EndLiveSession: plan {PlanId} is Closed; skipping scheduling rules for session {SessionId}.", plan.Id, memSessionId);
				return sessionInfo;
			}

			var todayEgypt = egyptDateTime.ToEgyptDate(nowUtc);
			var selectedDays = plan.MemorizationSessionDays;

			if (accuracy >= MemorizationSchedulingConstants.PassThreshold)
			{
				// ── SUCCESS PATH ────────────────────────────────────────────────────
				logger.LogInformation(
					"EndLiveSession: session {SessionId} passed with {Accuracy}%. Marking Completed, recovering absence balance.",
					memSessionId, accuracy);

				memSession.Status = PlanItemStatus.Completed;
				memSession.CompletedAt = nowUtc;

				// Recover absence balance by 1 toward zero (never positive)
				if (plan.ConsecutiveAbsenceBalance < 0)
				{
					plan.ConsecutiveAbsenceBalance = Math.Min(0, plan.ConsecutiveAbsenceBalance + 1);
					logger.LogInformation(
						"EndLiveSession: plan {PlanId} absence balance recovered to {Balance}.",
						plan.Id, plan.ConsecutiveAbsenceBalance);
				}

				// Unlock exactly one next Locked session if plan is still Active
				if (plan.Status == PlanStatus.Active)
				{
					var nextSession = await appContext.PlanMemorizationSessions
						.Where(s =>
							s.PlanId == plan.Id &&
							!s.IsDeleted &&
							s.Status == PlanItemStatus.Locked)
						.OrderBy(s => s.OrderIndex)
						.FirstOrDefaultAsync(cancellationToken);

					if (nextSession is not null)
					{
						nextSession.Status = PlanItemStatus.Available;
						nextSession.AvailableAt = nowUtc;
						nextSession.ExpireAt = egyptDateTime.ComputeExpireAtUtc(todayEgypt, selectedDays);
						// Newly unlocked session is the user's first attempt — recitation is gated to ExpireAt day.
						nextSession.IsFirstAttemptWindow = true;

						logger.LogInformation(
							"EndLiveSession: unlocked next memorization session {NextSessionId} for plan {PlanId}. ExpireAt={ExpireAt}.",
							nextSession.Id, plan.Id, nextSession.ExpireAt);
					}
					else
					{
						logger.LogInformation(
							"EndLiveSession: no more Locked sessions for plan {PlanId}; all sessions completed.", plan.Id);
					}
				}
			}
			else
			{
				// ── FAILED ATTEMPT PATH ─────────────────────────────────────────────
				// Keep the same session Available, extend the deadline, do not change balance.
				logger.LogInformation(
					"EndLiveSession: session {SessionId} failed with {Accuracy}% (below pass threshold). Rescheduling same session ExpireAt.",
					memSessionId, accuracy);

				var newExpireAt = egyptDateTime.ComputeExpireAtUtc(todayEgypt, selectedDays);
				memSession.ExpireAt = newExpireAt;
				// Mark as retry window — user can start anytime in AvailableAt..ExpireAt, no deadline-day restriction.
				// Once false, this must stay false for this session (never reset to true for the same session).
				memSession.IsFirstAttemptWindow = false;
				// Status remains Available; AvailableAt unchanged.

				logger.LogInformation(
					"EndLiveSession: session {SessionId} rescheduled ExpireAt to {ExpireAt}. IsFirstAttemptWindow=false (retry). Balance unchanged at {Balance}.",
					memSessionId, newExpireAt, plan.ConsecutiveAbsenceBalance);
			}

			return sessionInfo;
		}

		private static bool IsNonRecitable(SessionWord word) =>
			string.IsNullOrWhiteSpace(word.Text)
			|| ArabicNormalizer.IsNonRecitableMarker(word.Text)
			|| ArabicNormalizer.IsNonRecitableMarker(word.ImlaeiText);
	}
}
