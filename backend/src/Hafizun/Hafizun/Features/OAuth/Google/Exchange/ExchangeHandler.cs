using Hafizun.Common.Models;
using MediatR;

namespace Hafizun.Features.OAuth.Google.Exchange
{
	public record ExchangeQuery(string code) : IRequest<RequestResult<string>>
	{
	}
	public class ExchangeHandler : IRequestHandler<ExchangeQuery, RequestResult<string>>
	{
		public async Task<RequestResult<string>> Handle(ExchangeQuery request, CancellationToken cancellationToken)
		{
			
			return RequestResult<string>.Success("", "Successfully exchanged code for access token.");
		}
	}
}
