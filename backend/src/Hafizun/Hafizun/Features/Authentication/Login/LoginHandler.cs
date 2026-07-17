using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Common.Services;
using Hafizun.Domain.Entities;
using Microsoft.AspNetCore.Identity;

namespace Hafizun.Features.Authentication.Login
{
    public class LoginHandler
    {
        private readonly UserManager<AppUser> userManager;
        private readonly IJwtService jwtService;

        public LoginHandler(UserManager<AppUser> userManager, IJwtService jwtService)
        {
            this.userManager = userManager;
            this.jwtService = jwtService;
        }

        public async Task<IResult> Handle(LoginCommand command)
        {
            var user = await userManager.FindByEmailAsync(command.Email);
            if (user is null) 
            {
                return Results.BadRequest(
                    EndpointResponse<string>.Failure("", "بيانات تسجيل الدخول غير صحيحة أو غير مكتملة", ErrorCode.Unauthorized)
                    );
            }

            var isPasswordValid =
                await userManager.CheckPasswordAsync(user, command.Password);

            if (!isPasswordValid)
            {
                return Results.BadRequest(
                    EndpointResponse<string>.Failure("", "بيانات تسجيل الدخول غير صحيحة أو غير مكتملة", ErrorCode.Unauthorized)
                    );
            }

            if (!user.EmailConfirmed)
            {
                return Results.BadRequest(
                    EndpointResponse<string>.Failure(
                        "",
                        "يرجى تأكيد البريد الإلكتروني قبل تسجيل الدخول",
                        ErrorCode.Forbidden));
            }

            var token = jwtService.GenerateAccessToken(user, command.RememberMe);

            var response = new LoginResponse
            {
                AccessToken = token
            };

            return Results.Ok(
                EndpointResponse<LoginResponse>.Success(
                    response,
                    "Login successful"));
        }
    }
}
