using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Features.Authentication.Login;
using MediatR;
using Microsoft.AspNetCore.Cors.Infrastructure;

namespace Hafizun.Features.OAuth.Google.Exchange
{
	public record ExchangeQuery(string code) : IRequest<RequestResult<LoginResponse>>
	{
	}
	public class ExchangeHandler : IRequestHandler<ExchangeQuery, RequestResult<LoginResponse>>
	{
		IOtpService _otpService;
		public ExchangeHandler(IOtpService otpService)
		{
			_otpService = otpService;
		}
		public async Task<RequestResult<LoginResponse>> Handle(ExchangeQuery request, CancellationToken cancellationToken)
		{
			if (!_otpService.TryRedeemExchangeCode(request.code, out var token))
			{
				return RequestResult<LoginResponse>.Failure(default, "Invalid or expired code.", ErrorCode.BadRequest);
			}
			var tokens=token.Split(',');
			string accessToken = tokens[0];
			string refreshToken = tokens.Length > 1 ? tokens[1] : null;
			var loginResponse = new LoginResponse
			{
				AccessToken = accessToken,
				RefreshToken = refreshToken
			};
			return RequestResult<LoginResponse>.Success(loginResponse, "Successfully exchanged code for access token.");
		}
	}
}
