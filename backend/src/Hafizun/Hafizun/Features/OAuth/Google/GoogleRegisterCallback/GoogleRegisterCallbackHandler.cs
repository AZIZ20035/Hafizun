using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Hafizun.Persistence;
using MediatR;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;

namespace Hafizun.Features.OAuth.Google.GoogleRegisterCallback
{
	public record GoogleRegisterCallbackCommand(string Email, string FullName, string GoogleId) : IRequest<RequestResult<string>>;
	public class GoogleRegisterCallbackHandler : IRequestHandler<GoogleRegisterCallbackCommand, RequestResult<string>>
	{
		private readonly UserManager<AppUser> _userManager;
		public GoogleRegisterCallbackHandler (UserManager<AppUser> userManager, AppDbContext dbContext)
		{
			_userManager = userManager;
		}

		public async Task<RequestResult<string>> Handle(GoogleRegisterCallbackCommand request, CancellationToken cancellationToken)
		{
			AppUser appUser = await _userManager.FindByEmailAsync(request.Email);
			if (appUser == null)
			{
				AppUser user = new AppUser
				{
					UserName = request.Email,
					Email = request.Email,
					FullName = request.FullName,
					CreatedAt = DateTime.UtcNow,
					NormalizedEmail = request.Email.ToUpper(),
					NormalizedUserName = request.Email.ToUpper(),
					EmailConfirmed = true // Google already verified the email
				};
				await _userManager.CreateAsync(user);

				var loginInfo = new UserLoginInfo(
				   loginProvider: "Google",
				   providerKey: request.GoogleId,
				   providerDisplayName: "Google");

				var loginResult = await _userManager.AddLoginAsync(user, loginInfo);
			}


			return RequestResult<string>.Success("http://localhost:4200/auth", "Registered successfully");
		}
	}
}
