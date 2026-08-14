using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;
using Hafizun.Features.FreeRecitation.SessionStore;
using Hafizun.Features.Recitation.Services;
using Hafizun.Persistence;
using MediatR;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.Recitation.StartSession
{
	public class StartSessionHandler : IRequestHandler<StartSessionCommand, RequestResult<StartSessionResponse>>
	{
		private readonly QuranDbContext context;
		private readonly ImlaeiDbContext imlaeiContext;
		private readonly IRecitationSessionStore sessionStore;
		private readonly ICurrentUser currentUser;
		private readonly UserManager<AppUser> userManager;

		public StartSessionHandler(
			QuranDbContext context,
			ImlaeiDbContext imlaeiContext,
			IRecitationSessionStore sessionStore,
			ICurrentUser currentUser,
			UserManager<AppUser> userManager)
		{
			this.context = context;
			this.imlaeiContext = imlaeiContext;
			this.sessionStore = sessionStore;
			this.currentUser = currentUser;
			this.userManager = userManager;
		}

		public async Task<RequestResult<StartSessionResponse>> Handle(
			StartSessionCommand command,
			CancellationToken cancellationToken)
		{
			var userId = currentUser.UserId;
			if (userId == null)
			{
				return RequestResult<StartSessionResponse>.Failure(
					default,
					"المستخدم غير مسجل الدخول.",
					ErrorCode.Unauthorized);
			}

			var user = await userManager.FindByIdAsync(userId);
			if (user == null || user.IsDeleted)
			{
				return RequestResult<StartSessionResponse>.Failure(
					default,
					"لم يتم العثور على المستخدم.",
					ErrorCode.NotFound);
			}

			var words = await context.Words
				.AsNoTracking()
				.Where(x =>
					x.Surah == command.SurahNumber &&
					x.Ayah >= command.StartAyah &&
					x.Ayah <= command.EndAyah)
				.OrderBy(x => x.Ayah)
				.ThenBy(x => x.WordNumber)
				.ToListAsync(cancellationToken);

			var imlaeiWords = await imlaeiContext.Words
				.AsNoTracking()
				.Where(x =>
					x.Surah == command.SurahNumber &&
					x.Ayah >= command.StartAyah &&
					x.Ayah <= command.EndAyah)
				.ToDictionaryAsync(x => x.Id, cancellationToken);

			var sessionWords = words
				.Select((word, index) =>
				{
					var text = word.Text ?? string.Empty;
					var imlaeiText = imlaeiWords.TryGetValue(word.Id, out var iw) && !string.IsNullOrWhiteSpace(iw.Text)
						? iw.Text
						: text;
					return new SessionWord
					{
						GlobalIndex = index,
						SurahNumber = word.Surah,
						AyahNumber = word.Ayah,
						WordNumber = word.WordNumber,
						Text = text,
						ImlaeiText = imlaeiText,
						NormalizedText = ArabicNormalizer.Normalize(imlaeiText)
					};
				})
				.ToList();

			var sessionId = Guid.NewGuid().ToString();
			var session = new SessionState
			{
				SessionId = sessionId,
				UserId = userId,
				Cursor = 0,
				ExpectedWords = sessionWords,
				LastTranscript = string.Empty,
			};

			foreach (var word in session.ExpectedWords)
			{
				session.WordStatuses[word.GlobalIndex] = WordStatus.Hidden;
			}

			// Python ASR is opened later in StartStreaming (single lifecycle owner).
			await sessionStore.CreateAsync(session);

			return RequestResult<StartSessionResponse>.Success(
				new StartSessionResponse
				{
					SessionId = session.SessionId,
					StartedAt = DateTime.UtcNow,
				},
				"تم بدا الجلسة بنجاح.");
		}
	}
}
