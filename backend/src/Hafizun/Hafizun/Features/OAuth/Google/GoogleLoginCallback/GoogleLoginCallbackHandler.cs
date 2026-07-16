using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Common.Services;
using Hafizun.Domain.Entities;
using MediatR;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Cors.Infrastructure;
using Microsoft.AspNetCore.Identity;

namespace Hafizun.Features.OAuth.Google.GoogleLoginCallback
{
	public record GoogleLoginCallbackQuery(string email,string googleId) : IRequest<RequestResult<string>>
	{
	}

	public class GoogleLoginCallbackHandler : IRequestHandler<GoogleLoginCallbackQuery, RequestResult<string>>
	{
		private readonly UserManager<AppUser> _usermanger;
		private readonly IJwtService _jwtservice;
		public GoogleLoginCallbackHandler(UserManager<AppUser> usermanger, IJwtService jwtservice)
		{
			_usermanger = usermanger;
			_jwtservice = jwtservice;
		}
		public async Task<RequestResult<string>> Handle(GoogleLoginCallbackQuery request, CancellationToken cancellationToken)
		{

			var user = await _usermanger.FindByLoginAsync(
				"Google",
				request.googleId);
			if (user == null)
			{
				return RequestResult<string>.Failure(default, $"User with email {request.email} not found", ErrorCode.NotFound);
			}
			string token = _jwtservice.GenerateAccessToken(await _usermanger.FindByEmailAsync(request.email), true);
			var code = _jwtservice.GenerateExchangeCode(token);
			return RequestResult<string>.Success(code, "Login successful");
		}
	}
}
