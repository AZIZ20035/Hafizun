using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;
using Hafizun.Features.FreeRecitation.SessionStore;
using Hafizun.Features.Recitation.Services;
using Hafizun.Features.Recitation.Stores;
using Hafizun.Persistence;
using MediatR;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.Recitation.EndSession
{
	public class EndSessionHandler : IRequestHandler<EndSessionCommand, RequestResult<EndSessionResponse>>
	{
		private readonly ICurrentUser currentUser;
		private readonly UserManager<AppUser> userManager;
		private readonly IRecitationSessionStore sessionStore;
		private readonly IRecitationStreamingService streamingService;
		private readonly IStreamingConnectionStore connectionStore;
		private readonly QuranDbContext quranContext;

		public EndSessionHandler(
			ICurrentUser currentUser,
			UserManager<AppUser> userManager,
			IRecitationSessionStore sessionStore,
			IRecitationStreamingService streamingService,
			IStreamingConnectionStore connectionStore,
			QuranDbContext quranContext)
		{
			this.currentUser = currentUser;
			this.userManager = userManager;
			this.sessionStore = sessionStore;
			this.streamingService = streamingService;
			this.connectionStore = connectionStore;
			this.quranContext = quranContext;
		}

		public async Task<RequestResult<EndSessionResponse>> Handle(
			EndSessionCommand command,
			CancellationToken cancellationToken)
		{
			var userId = currentUser.UserId;
			if (userId == null)
			{
				return RequestResult<EndSessionResponse>.Failure(
					default,
					"المستخدم غير مسجل الدخول.",
					ErrorCode.Unauthorized);
			}

			var user = await userManager.FindByIdAsync(userId);
			if (user == null || user.IsDeleted)
			{
				return RequestResult<EndSessionResponse>.Failure(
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

					return RequestResult<EndSessionResponse>.Success(
						new EndSessionResponse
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

				return RequestResult<EndSessionResponse>.Failure(
					default,
					"الجلسة غير موجودة.",
					ErrorCode.NotFound);
			}

			if (!string.Equals(session.UserId, userId, StringComparison.Ordinal))
			{
				return RequestResult<EndSessionResponse>.Failure(
					default,
					"غير مسموح بإنهاء هذه الجلسة.",
					ErrorCode.Forbidden);
			}

			// Cleanup session state & active connection
			await streamingService.StopStreamingAsync(command.SessionId, cancellationToken);
			await connectionStore.RemoveBySessionIdAsync(command.SessionId);
			await sessionStore.RemoveAsync(command.SessionId);

			if (command.IsAborted)
			{
				return RequestResult<EndSessionResponse>.Success(
					new EndSessionResponse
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

			// Compute analytics in-memory (no DB persistence for Tarteel session)
			var now = DateTime.UtcNow;
			var duration = command.DurationSeconds.HasValue && command.DurationSeconds.Value >= 0
				? TimeSpan.FromSeconds(command.DurationSeconds.Value)
				: (now - session.StartedAtUtc);

			int totalWords = 0;
			int correctWords = 0;
			int mistakeCount = 0;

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

			// Resolve Surah info
			int surahId = session.ExpectedWords.FirstOrDefault()?.SurahNumber ?? 0;
			int startAyah = session.ExpectedWords.Count > 0 ? session.ExpectedWords.Min(w => w.AyahNumber) : 0;
			int endAyah = session.ExpectedWords.Count > 0 ? session.ExpectedWords.Max(w => w.AyahNumber) : 0;

			var lastReadWord = session.ExpectedWords
				.Where(w => session.WordStatuses.TryGetValue(w.GlobalIndex, out var s) && s != WordStatus.Hidden)
				.LastOrDefault();

			int? lastReadAyah = lastReadWord?.AyahNumber;
			int? lastReadSurahId = lastReadWord?.SurahNumber;

			var surahEntity = surahId > 0
				? await quranContext.Surahs.AsNoTracking().FirstOrDefaultAsync(s => s.Id == surahId, cancellationToken)
				: null;

			string surahName = surahEntity is not null
				? (!string.IsNullOrWhiteSpace(surahEntity.NameArabic) ? surahEntity.NameArabic : surahEntity.Name)
				: $"سورة {surahId}";

			string? lastReadSurahName = lastReadWord != null ? surahName : null;

			return RequestResult<EndSessionResponse>.Success(
				new EndSessionResponse
				{
					SessionId = session.SessionId,
					SurahId = surahId,
					SurahName = surahName,
					StartAyah = startAyah,
					EndAyah = endAyah,
					LastReadAyah = lastReadAyah,
					LastReadSurahName = lastReadSurahName,
					LastReadSurahId = lastReadSurahId,
					AccuracyPercentage = accuracy,
					DurationSeconds = Math.Round(duration.TotalSeconds, 1),
					TotalWords = totalWords,
					CorrectWords = correctWords,
					MistakeCount = mistakeCount,
					AiCoachComments = new List<AiCoachCommentDto>(),
					WordsNeedingAttention = wordsNeedingAttention
				},
				"تم إنهاء الجلسة بنجاح.");
		}

		private static bool IsNonRecitable(SessionWord word) =>
			string.IsNullOrWhiteSpace(word.Text)
			|| ArabicNormalizer.IsNonRecitableMarker(word.Text)
			|| ArabicNormalizer.IsNonRecitableMarker(word.ImlaeiText);
	}
}
