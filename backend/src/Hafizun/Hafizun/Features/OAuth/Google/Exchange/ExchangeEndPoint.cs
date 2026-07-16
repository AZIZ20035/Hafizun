using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Models;
using MediatR;

namespace Hafizun.Features.OAuth.Google.Exchange
{
	public class ExchangeEndPoint : IEndpoint
	{
		public void MapEndpoint(IEndpointRouteBuilder app)
		{
			app.MapPost(ApiRoutes.OAuthRegister.exchange,
			(IMediator mediator) =>
			{
				var res = mediator.Send(new ExchangeQuery("")).Result;
				return Results.Ok(EndpointResponse<string>.Success(res.Data, res.message));

			});
		}
	}
}
