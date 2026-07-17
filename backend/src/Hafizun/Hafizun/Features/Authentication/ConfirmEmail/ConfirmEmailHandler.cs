using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Microsoft.AspNetCore.Identity;

namespace Hafizun.Features.Authentication.ConfirmEmail
{
    public class ConfirmEmailHandler
    {
        private readonly UserManager<AppUser> _userManager;

        public ConfirmEmailHandler(UserManager<AppUser> userManager)
        {
            _userManager = userManager;
        }

        public async Task<IResult> Handle(ConfirmEmailCommand command)
        {
            if (string.IsNullOrWhiteSpace(command.UserId) || string.IsNullOrWhiteSpace(command.Token))
            {
                return Results.BadRequest(EndpointResponse<string>.Failure(string.Empty, "User ID and token are required.", ErrorCode.BadRequest));
            }

            var user = await _userManager.FindByIdAsync(command.UserId);
            if (user is null)
            {
                return Results.NotFound(EndpointResponse<string>.Failure(string.Empty, "User not found.", ErrorCode.NotFound));
            }

            if (user.EmailConfirmed)
            {
                return Results.Ok(EndpointResponse<string>.Success(string.Empty, "Email is already confirmed."));
            }

            var result = await _userManager.ConfirmEmailAsync(user, command.Token);
            if (!result.Succeeded)
            {
                return Results.BadRequest(EndpointResponse<string>.Failure(string.Empty, "Invalid or expired confirmation token.", ErrorCode.BadRequest));
            }

            return Results.Ok(EndpointResponse<string>.Success(string.Empty, "Email confirmed successfully."));
        }
    }
}
