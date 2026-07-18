using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using MediatR;
using Microsoft.AspNetCore.Cors.Infrastructure;

namespace Hafizun.Features.OAuth.Google.Exchange
{
	public record ExchangeQuery(string code) : IRequest<RequestResult<string>>
	{
	}
	public class ExchangeHandler : IRequestHandler<ExchangeQuery, RequestResult<string>>
	{
		IOtpService _otpService;
		public ExchangeHandler(IOtpService otpService)
		{
			_otpService = otpService;
		}
		public async Task<RequestResult<string>> Handle(ExchangeQuery request, CancellationToken cancellationToken)
		{
			if (!_otpService.TryRedeemExchangeCode(request.code, out var token))
			{
				return RequestResult<string>.Failure(default, "Invalid or expired code.", ErrorCode.BadRequest);
			}

			return RequestResult<string>.Success(token, "Successfully exchanged code for access token.");
		}
	}
}
