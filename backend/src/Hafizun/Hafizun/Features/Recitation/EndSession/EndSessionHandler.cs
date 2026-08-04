using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Hafizun.Features.FreeRecitation.SessionStore;
using Hafizun.Features.Recitation.Services;
using Hafizun.Features.Recitation.Stores;
using MediatR;
using Microsoft.AspNetCore.Identity;

namespace Hafizun.Features.Recitation.EndSession
{
	public class EndSessionHandler : IRequestHandler<EndSessionCommand, RequestResult<string>>
	{
		private readonly ICurrentUser currentUser;
		private readonly UserManager<AppUser> userManager;
		private readonly IRecitationSessionStore sessionStore;
		private readonly IRecitationStreamingService streamingService;
		private readonly IStreamingConnectionStore connectionStore;

		public EndSessionHandler(
			ICurrentUser currentUser,
			UserManager<AppUser> userManager,
			IRecitationSessionStore sessionStore,
			IRecitationStreamingService streamingService,
			IStreamingConnectionStore connectionStore)
		{
			this.currentUser = currentUser;
			this.userManager = userManager;
			this.sessionStore = sessionStore;
			this.streamingService = streamingService;
			this.connectionStore = connectionStore;
		}

		public async Task<RequestResult<string>> Handle(
			EndSessionCommand command,
			CancellationToken cancellationToken)
		{
			var userId = currentUser.UserId;
			if (userId == null)
			{
				return RequestResult<string>.Failure(
					"",
					"المستخدم غير مسجل الدخول.",
					ErrorCode.Unauthorized);
			}

			var user = await userManager.FindByIdAsync(userId);
			if (user == null || user.IsDeleted)
			{
				return RequestResult<string>.Failure(
					"",
					"لم يتم العثور على المستخدم.",
					ErrorCode.NotFound);
			}

			var session = await sessionStore.GetAsync(command.SessionId);
			if (session is null)
			{
				return RequestResult<string>.Failure(
					"",
					"الجلسة غير موجودة.",
					ErrorCode.NotFound);
			}

			if (!string.Equals(session.UserId, userId, StringComparison.Ordinal))
			{
				return RequestResult<string>.Failure(
					"",
					"غير مسموح بإنهاء هذه الجلسة.",
					ErrorCode.Forbidden);
			}

			await streamingService.StopStreamingAsync(command.SessionId, cancellationToken);
			await connectionStore.RemoveBySessionIdAsync(command.SessionId);
			await sessionStore.RemoveAsync(command.SessionId);

			return RequestResult<string>.Success(
				"",
				"تم الانتهاء من الجلسة بنجاح.");
		}
	}
}
