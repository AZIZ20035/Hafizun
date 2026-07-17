using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using MediatR;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;

namespace Hafizun.Features.OAuth.Google.GoogleLogin
{
	public record GoogleLoginquery : IRequest<RequestResult<AuthenticationProperties>>
	{
	}

	public class GoogleLoginCallbackHandler : IRequestHandler<GoogleLoginquery, RequestResult<AuthenticationProperties>>
	{
		private readonly UserManager<AppUser> _usermanger;
		public GoogleLoginCallbackHandler(UserManager<AppUser> usermanger)
		{
			_usermanger = usermanger;
		}
		public async Task<RequestResult<AuthenticationProperties>> Handle(GoogleLoginquery request, CancellationToken cancellationToken)
		{

			return RequestResult<AuthenticationProperties>.Success(new AuthenticationProperties
			{
				RedirectUri = "https://localhost:5001/api/google/login/callback"
			}, "Login successfully");

		
		}
	}
}
