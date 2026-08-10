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

		public EndLiveSessionHandler(
			ICurrentUser currentUser,
			UserManager<AppUser> userManager,
			IRecitationSessionStore sessionStore,
			IRecitationStreamingService streamingService,
			IStreamingConnectionStore connectionStore,
			AppDbContext appContext)
		{
			this.currentUser = currentUser;
			this.userManager = userManager;
			this.sessionStore = sessionStore;
			this.streamingService = streamingService;
			this.connectionStore = connectionStore;
			this.appContext = appContext;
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

					// Only store incorrect words to reduce storage
					wordResults.Add(new RecitationWordResult
					{
						Id = Guid.NewGuid(),
						GlobalIndex = expectedWord.GlobalIndex,
						SurahNumber = expectedWord.SurahNumber,
						AyahNumber = expectedWord.AyahNumber,
						WordNumber = expectedWord.WordNumber,
						ExpectedWord = expectedWord.Text,
						SpokenWord = session.SpokenWords.TryGetValue(expectedWord.GlobalIndex, out var sw) ? sw : string.Empty,
						Status = status
					});
				}
			}

			double accuracy = totalWords > 0
				? Math.Round((double)correctWords / totalWords * 100, 2)
				: 0;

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
					AccuracyPercentage = accuracy,
					TotalWords = totalWords,
					CorrectWords = correctWords,
					MistakeCount = mistakeCount,
					DurationSeconds = Math.Round(duration.TotalSeconds, 1)
				},
				"تم الانتهاء من الجلسة بنجاح.");
		}
	}
}
