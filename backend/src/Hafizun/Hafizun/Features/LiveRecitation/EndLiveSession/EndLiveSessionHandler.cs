using System.Text;
using System.Text.Json;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Hafizun.Domain.Enums;
using Hafizun.Features.FreeRecitation.Enums;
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

		public EndLiveSessionHandler(
			ICurrentUser currentUser,
			UserManager<AppUser> userManager,
			IRecitationSessionStore sessionStore,
			IRecitationStreamingService streamingService,
			IStreamingConnectionStore connectionStore,
			AppDbContext appContext,
			QuranDbContext quranContext)
		{
			this.currentUser = currentUser;
			this.userManager = userManager;
			this.sessionStore = sessionStore;
			this.streamingService = streamingService;
			this.connectionStore = connectionStore;
			this.appContext = appContext;
			this.quranContext = quranContext;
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
			var duration = now - session.StartedAtUtc;

			int totalWords = session.ExpectedWords.Count;
			int correctWords = 0;
			int mistakeCount = 0;

			var wordResults = new List<RecitationWordResult>();
			var wordsNeedingAttention = new List<WordAttentionItemDto>();

			foreach (var expectedWord in session.ExpectedWords)
			{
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
				.OrderBy(g => g.Key)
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

			// ── Mark the plan task as Completed ──
			if (string.Equals(session.LiveTaskType, "NewMemorization", StringComparison.Ordinal))
			{
				var memSession = await appContext.PlanMemorizationSessions
					.FirstOrDefaultAsync(s => s.Id == session.LiveTaskId, cancellationToken);

				if (memSession is not null)
				{
					memSession.Status = PlanItemStatus.Completed;
					memSession.CompletedAt = now;
				}
			}
			else
			{
				var reviewTask = await appContext.PlanReviewTasks
					.FirstOrDefaultAsync(t => t.Id == session.LiveTaskId, cancellationToken);

				if (reviewTask is not null)
				{
					reviewTask.Status = PlanItemStatus.Completed;
					reviewTask.CompletedAt = now;
					reviewTask.Result = accuracy;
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
					IsMultiSurah = isMultiSurah,
					SurahRanges = surahRanges,
					AccuracyPercentage = accuracy,
					DurationSeconds = Math.Round(duration.TotalSeconds, 1),
					TotalWords = totalWords,
					CorrectWords = correctWords,
					MistakeCount = mistakeCount,
					AiCoachComments = new List<AiCoachCommentDto>(),
					WordsNeedingAttention = wordsNeedingAttention
				},
				"تم إنهاء الجلسة وحفظ الإنجاز بنجاح.");
		}
	}
}
