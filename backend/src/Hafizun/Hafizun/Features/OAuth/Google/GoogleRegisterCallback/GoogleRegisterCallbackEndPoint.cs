using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using MediatR;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.Google;
using Microsoft.AspNetCore.Identity;
using System.Security.Claims;
using System.Security.Principal;

namespace Hafizun.Features.OAuth.Google.GoogleRegisterCallback
{
	public class GoogleRegisterCallbackEndPoint : IEndpoint
	{
		public void MapEndpoint(IEndpointRouteBuilder app)
		{
			app.MapGet(ApiRoutes.OAuthRegister.registerCallback, async (HttpContext httpContext,IMediator mediator) =>
			{
				var authResult = await httpContext.AuthenticateAsync(
			IdentityConstants.ExternalScheme);

				if (!authResult.Succeeded || authResult.Principal is null)
				{
					return Results.Unauthorized();
				}
				var principal = authResult.Principal!;
				string? googleId = principal.FindFirstValue(ClaimTypes.NameIdentifier);
				string email = principal.FindFirst(ClaimTypes.Email)?.Value;
				string fullName = principal.FindFirst(ClaimTypes.Name)?.Value;
				string firstName = principal.FindFirst(ClaimTypes.GivenName)?.Value;
				string lastName = principal.FindFirst(ClaimTypes.Surname)?.Value;

				var result = await mediator.Send(new GoogleRegisterCallbackCommand(email, fullName, googleId), httpContext.RequestAborted);

				return Results.Redirect(
				result.Data);

			}).AllowAnonymous()
			.WithTags("OAuth-Google");

		}
	}
}
