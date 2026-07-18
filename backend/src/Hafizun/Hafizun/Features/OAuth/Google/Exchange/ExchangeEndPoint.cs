using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Models;
using Hafizun.Features.Authentication.Login;
using MediatR;
using Microsoft.AspNetCore.Mvc;

namespace Hafizun.Features.OAuth.Google.Exchange
{
	public class ExchangeEndPoint : IEndpoint
	{
		public void MapEndpoint(IEndpointRouteBuilder app)
		{
			app.MapPost(ApiRoutes.OAuthRegister.exchange,
			(IMediator mediator,[FromQuery]string code) =>
			{
				var res = mediator.Send(new ExchangeQuery(code)).Result;
				if (res.IsSuccess == false)
				{
					return Results.BadRequest(EndpointResponse<LoginResponse>.Failure(res.Data, res.message, res.ErrorCode));
				}
				return Results.Ok(EndpointResponse<LoginResponse>.Success(res.Data, res.message));
			})
			.WithTags("OAuth-Google");
		}
	}
}
