using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using MediatR;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;

namespace Hafizun.Features.OAuth.Google.GoogleRegister
{
	public record GoogleRegisterQuery : IRequest<RequestResult<AuthenticationProperties>>;

	public class GoogleRegisterHandler : IRequestHandler<GoogleRegisterQuery, RequestResult<AuthenticationProperties>>
	{
		public Task<RequestResult<AuthenticationProperties>> Handle(GoogleRegisterQuery request, CancellationToken cancellationToken)
		{
			return Task.FromResult(RequestResult<AuthenticationProperties>.Success(new AuthenticationProperties
			{
				RedirectUri = "https://localhost:5001/api/google/register/callback"
			},"Registered successfully"));
		}
	}
}
