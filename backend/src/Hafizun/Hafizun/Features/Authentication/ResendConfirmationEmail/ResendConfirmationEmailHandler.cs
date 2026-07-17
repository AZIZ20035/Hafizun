using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Microsoft.AspNetCore.Identity;

namespace Hafizun.Features.Authentication.ResendConfirmationEmail
{
    public class ResendConfirmationEmailHandler
    {
        private readonly UserManager<AppUser> _userManager;
        private readonly IEmailConfirmationService _emailConfirmationService;

        public ResendConfirmationEmailHandler(
            UserManager<AppUser> userManager,
            IEmailConfirmationService emailConfirmationService)
        {
            _userManager = userManager;
            _emailConfirmationService = emailConfirmationService;
        }

        public async Task<IResult> Handle(ResendConfirmationEmailCommand command)
        {
            if (string.IsNullOrWhiteSpace(command.Email))
            {
                return Results.BadRequest(EndpointResponse<string>.Failure(string.Empty, "Email is required.", ErrorCode.BadRequest));
            }

            // Always return the same success message to avoid revealing whether the email exists.
            const string genericMessage = "If an account with that email exists and is not confirmed, a verification email has been sent.";

            var user = await _userManager.FindByEmailAsync(command.Email);
            if (user is null || user.EmailConfirmed)
            {
                return Results.Ok(EndpointResponse<string>.Success(string.Empty, genericMessage));
            }

            await _emailConfirmationService.SendConfirmationEmailAsync(user);

            return Results.Ok(EndpointResponse<string>.Success(string.Empty, genericMessage));
        }
    }
}
