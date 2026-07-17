using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Features.OAuth.Google.GoogleLoginCallback;
using MediatR;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Google;
using Microsoft.AspNetCore.Components.Forms;
using Microsoft.AspNetCore.Identity;
using System.Security.Claims;
using System.Security.Principal;

namespace Hafizun.Features.OAuth.Google.GoogleLogin
{
	public class GoogleLoginCallbackEndPoint : IEndpoint
	{
		
		public void MapEndpoint(IEndpointRouteBuilder app)
		{
			app.MapGet(ApiRoutes.OAuthRegister.loginCallback, async (HttpContext httpContext, IMediator mediator) =>
			{
				var authResult = await httpContext.AuthenticateAsync(
				IdentityConstants.ExternalScheme);

				if (!authResult.Succeeded || authResult.Principal is null)
				{
					return Results.Unauthorized();
				}
				var principal = authResult.Principal!;
				string? googleId = principal.FindFirstValue(ClaimTypes.NameIdentifier);
				string? email = principal.FindFirstValue(ClaimTypes.Email);

				var result = await mediator.Send(new GoogleLoginCallbackQuery(email,googleId));

				if (!result.IsSuccess)
				{
					return Results.Redirect(
									$"http://localhost:4200/auth?errors={result.message}");
				}

				return Results.Redirect(
					$"http://localhost:4200/auth?code={result.Data}");

			}).AllowAnonymous()
			.WithTags("OAuth-Google");



		}


	}
}
