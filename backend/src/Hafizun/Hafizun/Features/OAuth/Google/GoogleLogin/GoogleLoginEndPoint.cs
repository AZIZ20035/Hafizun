using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using MediatR;
using Microsoft.AspNetCore.Authentication.Google;
using Microsoft.AspNetCore.Components.Forms;

namespace Hafizun.Features.OAuth.Google.GoogleLogin
{
	public class GoogleLoginEndPoint : IEndpoint
	{
		
		public void MapEndpoint(IEndpointRouteBuilder app)
		{
			app.MapGet(ApiRoutes.OAuthRegister.login, async (IMediator mediator) =>
			{
				var result = await mediator.Send(new GoogleLoginquery());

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
