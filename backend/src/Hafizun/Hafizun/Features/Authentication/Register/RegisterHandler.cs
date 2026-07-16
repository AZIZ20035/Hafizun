using Hafizun.Common.Contracts;
using Hafizun.Common.Models;
using Hafizun.Common.Services;
using Hafizun.Domain.Entities;
using Microsoft.AspNetCore.Identity;

namespace Hafizun.Features.Authentication.Register
{
    public class RegisterHandler
    {
        private readonly UserManager<AppUser> userManager;
        private readonly IEmailConfirmationService _emailConfirmationService;

        public RegisterHandler(UserManager<AppUser> userManager, IEmailConfirmationService emailConfirmationService)
        {
            this.userManager = userManager;
            _emailConfirmationService = emailConfirmationService;
        }

        public async Task<IResult> Handle(RegisterCommand command)
        {
            AppUser user = new AppUser
            {
                FullName = command.FullName,
                UserName = command.UserName,
                Email = command.Email,
                PhoneNumber = command.PhoneNumber,
                CreatedAt = DateTime.Now
            };

            var result = await userManager.CreateAsync(user, command.Password);

            if (!result.Succeeded) 
            {
                return Results.BadRequest(result.Errors);
            }

            // for confirm email 
            await _emailConfirmationService.SendConfirmationEmailAsync(user);

            return Results.Ok(
                EndpointResponse<string>.Success("", "Registered Successfully")
            );
        }
    }
}
