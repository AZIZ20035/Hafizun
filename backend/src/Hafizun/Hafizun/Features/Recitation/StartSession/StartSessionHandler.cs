using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;
using Hafizun.Features.FreeRecitation.SessionStore;
using Hafizun.Features.Recitation.Asr;
using Hafizun.Persistence;
using MediatR;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.Recitation.StartSession
{
	public class StartSessionHandler : IRequestHandler<StartSessionCommand, RequestResult<StartSessionResponse>>
	{
		private readonly QuranDbContext context;
		private readonly IRecitationSessionStore sessionStore;
		private readonly ICurrentUser currentUser;
		private readonly UserManager<AppUser> userManager;
		private readonly IPythonAsrClientFactory asrClientFactory;

		public StartSessionHandler(
			QuranDbContext context,
			IRecitationSessionStore sessionStore,
			ICurrentUser currentUser,
			UserManager<AppUser> userManager,
			IPythonAsrClientFactory asrClientFactory)
		{
			this.context = context;
			this.sessionStore = sessionStore;
			this.currentUser = currentUser;
			this.userManager = userManager;
			this.asrClientFactory = asrClientFactory;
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

			var sessionWords = words
				.Select((word, index) => new SessionWord
				{
					GlobalIndex = index,
					SurahNumber = word.Surah,
					AyahNumber = word.Ayah,
					WordNumber = word.WordNumber,
					Text = word.Text
				})
				.ToList();

			var sessionId = Guid.NewGuid().ToString();
			var session = new SessionState
			{
				SessionId = sessionId,
				Cursor = 0,
				ExpectedWords = sessionWords,
				LastTranscript = string.Empty,
			};

			foreach (var word in session.ExpectedWords)
			{
				session.WordStatuses[word.GlobalIndex] = WordStatus.Hidden;
			}

			IPythonAsrClient? asrClient = null;
			try
			{
				asrClient = asrClientFactory.Create();
				await asrClient.ConnectAndHandshakeAsync(cancellationToken);

				session.AsrClient = asrClient;
				session.AsrSessionId = asrClient.SessionId;
				await sessionStore.CreateAsync(session);

				return RequestResult<StartSessionResponse>.Success(
					new StartSessionResponse
					{
						SessionId = session.SessionId,
						StartedAt = DateTime.UtcNow,
					},
					"تم بدا الجلسة بنجاح.");
			}
			catch (Exception)
			{
				if (asrClient is not null)
				{
					await asrClient.DisposeAsync();
				}

				return RequestResult<StartSessionResponse>.Failure(
					default,
					"تعذر الاتصال بخدمة التعرف على الصوت. حاول مرة أخرى.",
					ErrorCode.ServiceUnavailable);
			}
		}
	}
}
