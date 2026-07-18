using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Microsoft.AspNetCore.Identity;

namespace Hafizun.Features.Authentication.Register
{
    public class RegisterHandler
    {
        private readonly UserManager<AppUser> userManager;

        public RegisterHandler(UserManager<AppUser> userManager)
        {
            this.userManager = userManager;
        }

        public async Task<IResult> Handle(RegisterCommand command)
        {
            AppUser user = new AppUser
            {
                FullName = command.FullName,
                UserName = command.UserName,
                Email = command.Email,
                PhoneNumber = command.PhoneNumber,
                CreatedAt = DateTime.UtcNow
            };

            var result = await userManager.CreateAsync(user, command.Password);

            if (!result.Succeeded) 
            {
                return Results.BadRequest(result.Errors);
            }

            return Results.Ok(
                EndpointResponse<string>.Success("", "Registered Successfully")
            );
        }
    }
}
