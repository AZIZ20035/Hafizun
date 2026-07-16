using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using MediatR;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;

namespace Hafizun.Features.OAuth.Google.GoogleLoginCallback
{
	public record GoogleLoginCallbackQuery(string email,string googleId) : IRequest<RequestResult<string>>
	{
	}

	public class GoogleLoginCallbackHandler : IRequestHandler<GoogleLoginCallbackQuery, RequestResult<string>>
	{
		private readonly UserManager<AppUser> _usermanger;
		public GoogleLoginCallbackHandler(UserManager<AppUser> usermanger)
		{
			_usermanger = usermanger;
		}
		public async Task<RequestResult<string>> Handle(GoogleLoginCallbackQuery request, CancellationToken cancellationToken)
		{

			var user = await _usermanger.FindByLoginAsync(
				"Google",
				request.googleId);
			if (user == null)
			{
				return RequestResult<string>.Failure(ErrorCode.NotFound, $"User with email {request.email} not found");
			}
			return RequestResult<string>.Success("Token", "Login successful");
		}
	}
}
