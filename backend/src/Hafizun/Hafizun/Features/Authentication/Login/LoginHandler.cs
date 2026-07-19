using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Common.Services;
using Hafizun.Domain.Entities;
using Hafizun.Persistence;
using Microsoft.AspNetCore.Identity;

namespace Hafizun.Features.Authentication.Login
{
    public class LoginHandler
    {
        private readonly UserManager<AppUser> userManager;
        private readonly IJwtService jwtService;
        private readonly ITokenHasherService tokenHasher;
        private readonly AppDbContext context;
        private readonly IRefreshTokenService refreshTokenService;

        public LoginHandler(UserManager<AppUser> userManager, 
            IJwtService jwtService,
            ITokenHasherService tokenHasher,
            AppDbContext context,
            IRefreshTokenService refreshTokenService)
        {
            this.userManager = userManager;
            this.jwtService = jwtService;
            this.tokenHasher = tokenHasher;
            this.context = context;
            this.refreshTokenService = refreshTokenService;
        }

        public async Task<RequestResult<LoginResponse>> Handle(LoginCommand command)
        {
            var user = await userManager.FindByEmailAsync(command.Email);
            if (user is null) 
            {
                return
                    RequestResult<LoginResponse>.Failure(
                        default,
                        "بيانات تسجيل الدخول غير صحيحة أو غير مكتملة",
                        ErrorCode.Unauthorized);
            }

            var isPasswordValid =
                await userManager.CheckPasswordAsync(user, command.Password);

            if (!isPasswordValid)
            {
                return
                    RequestResult<LoginResponse>.Failure(
                        default,
                        "بيانات تسجيل الدخول غير صحيحة أو غير مكتملة",
                        ErrorCode.Unauthorized);
            }

            var accessToken = jwtService.GenerateAccessToken(user);
            var refreshToken = jwtService.GenerateRefreshToken();
            var hashedRefreshToken = tokenHasher.Hash(refreshToken);

            var newRefreshToken = new RefreshToken
            {
                Id = Guid.NewGuid(),
                TokenHash = hashedRefreshToken,
                CreatedOn = DateTime.UtcNow,
                ExpiresOn = command.RememberMe
                ? DateTime.UtcNow.AddDays(7) 
                : DateTime.UtcNow.AddDays(1),
                UserId = user.Id,
            };

            context.RefreshTokens.Add(newRefreshToken);

            await refreshTokenService.RevokeAllUserTokensAsync(user.Id);
            await context.SaveChangesAsync();
            if (!user.EmailConfirmed)
            {
                return 
                    RequestResult<LoginResponse>.Failure(
                        default,
                        "يرجى تأكيد البريد الإلكتروني قبل تسجيل الدخول",
                        ErrorCode.Forbidden);
            }

            var response = new LoginResponse
            {
                AccessToken = accessToken,
                RefreshToken = refreshToken
            };

            return 
                RequestResult<LoginResponse>.Success(
                    response,
                    "Login successful");
        }
    }
}
