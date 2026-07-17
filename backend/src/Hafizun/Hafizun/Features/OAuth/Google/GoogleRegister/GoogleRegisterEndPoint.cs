using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Models;
using Hafizun.Features.OAuth.Google.GoogleRegister;
using MediatR;
using Microsoft.AspNetCore.Authentication.Google;

namespace Hafizun.Features.OAuth.Google.GoogleRegister
{
	public class GoogleRegisterEndPoint : IEndpoint
	{
		public void MapEndpoint(IEndpointRouteBuilder app)
		{
			app.MapGet(ApiRoutes.OAuthRegister.register, async (IMediator mediator) =>
			{
				var result = await mediator.Send(new GoogleRegisterQuery());

				return Results.Challenge(
					result.Data,
					authenticationSchemes:
					[
						GoogleDefaults.AuthenticationScheme
					]);
			}).AllowAnonymous()
			.WithTags("OAuth-Google");

		}
	}
}
