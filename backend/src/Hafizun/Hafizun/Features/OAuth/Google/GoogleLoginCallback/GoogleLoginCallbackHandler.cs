using Azure.Core;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Common.Services;
using Hafizun.Domain.Entities;
using Hafizun.Features.Authentication.Login;
using Hafizun.Persistence;
using MediatR;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Cors.Infrastructure;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using static Microsoft.EntityFrameworkCore.DbLoggerCategory.Database;

namespace Hafizun.Features.OAuth.Google.GoogleLoginCallback
{
	public record GoogleLoginCallbackQuery(string email,string googleId) : IRequest<RequestResult<string>>
	{
	}

	public class GoogleLoginCallbackHandler : IRequestHandler<GoogleLoginCallbackQuery, RequestResult<string>>
	{
		private readonly UserManager<AppUser> _usermanger;
		private readonly IJwtService _jwtservice;
		private readonly IOtpService _otpService;
		private readonly ITokenHasherService _tokenHasher;
		private readonly AppDbContext _context;
		private readonly IRefreshTokenService _refreshTokenService;

        public GoogleLoginCallbackHandler(UserManager<AppUser> usermanger,
			IJwtService jwtservice,
			IOtpService otpService,
			ITokenHasherService tokenHasher,
			AppDbContext context,
			IRefreshTokenService refreshTokenService
            )
		{
			_usermanger = usermanger;
			_jwtservice = jwtservice;
			_otpService = otpService;
			_tokenHasher = tokenHasher;
			_context = context;
			_refreshTokenService = refreshTokenService;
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
			string token = _jwtservice.GenerateAccessToken(await _usermanger.FindByEmailAsync(request.email));
			var refreshToken = _jwtservice.GenerateRefreshToken();
			var hashedRefreshToken = _tokenHasher.Hash(refreshToken);

			var newRefreshToken = new RefreshToken
			{
				Id = Guid.NewGuid(),
				TokenHash = hashedRefreshToken,
				CreatedOn = DateTime.UtcNow,
				ExpiresOn = DateTime.UtcNow.AddDays(7),
				UserId = user.Id,
			};


			_context.RefreshTokens.Add(newRefreshToken);
            await _refreshTokenService.RevokeAllUserTokensAsync(user.Id);
            await _context.SaveChangesAsync();
			var response = new LoginResponse
			{
				AccessToken = token,
				RefreshToken = refreshToken
			};
			var code = _otpService.GenerateExchangeCode($"{response.AccessToken},{response.RefreshToken}");
			return RequestResult<string>.Success(code, "Login successful");
		}
	}
}
