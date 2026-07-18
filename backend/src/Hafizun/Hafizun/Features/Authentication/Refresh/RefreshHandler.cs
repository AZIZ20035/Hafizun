using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Hafizun.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.Authentication.Refresh
{
    public class RefreshHandler
    {
        private readonly UserManager<AppUser> userManager;
        private readonly IJwtService jwtService;
        private readonly ITokenHasherService tokenHasherService;
        private readonly AppDbContext context;
        private readonly IRefreshTokenService refreshTokenService;

        public RefreshHandler(UserManager<AppUser> userManager,
            IJwtService jwtService,
            ITokenHasherService tokenHasherService,
            AppDbContext context,
            IRefreshTokenService refreshTokenService)
        {
            this.userManager = userManager;
            this.jwtService = jwtService;
            this.tokenHasherService = tokenHasherService;
            this.context = context;
            this.refreshTokenService = refreshTokenService;
        }


        public async Task<IResult>Handle(RefreshCommand command)
        {
            var tokenHash = tokenHasherService.Hash(command.RefreshToken);

            var refreshToken = await context.RefreshTokens
                .Include(x => x.User)
                .FirstOrDefaultAsync(x => x.TokenHash == tokenHash);

            if(refreshToken is null)
            {
                return Results.Json(
                    EndpointResponse<string>.Failure(
                        "",
                        "Access token is invalid or expired.",
                        ErrorCode.Unauthorized),
                    statusCode: StatusCodes.Status401Unauthorized);
            }

            if (!refreshToken.IsActive)
            {
                await refreshTokenService.RevokeAllUserTokensAsync(refreshToken.UserId);
                return Results.Json(
                    EndpointResponse<string>.Failure(
                        "",
                        "Access token is invalid or expired.",
                        ErrorCode.Unauthorized),
                    statusCode: StatusCodes.Status401Unauthorized);
            }

            var newAccessToken = jwtService.GenerateAccessToken(refreshToken.User);
            var newRefreshToken = jwtService.GenerateRefreshToken();
            var newHash = tokenHasherService.Hash(newRefreshToken);

            refreshToken.RevokedOn = DateTime.UtcNow;

            context.RefreshTokens.Add(new RefreshToken
            {
                Id = Guid.NewGuid(),
                TokenHash = newHash,
                UserId = refreshToken.UserId,
                CreatedOn = DateTime.UtcNow,
                ExpiresOn = refreshToken.ExpiresOn,
            });

            await context.SaveChangesAsync();

            var response = new RefreshResponse
            {
                AccessToken = newAccessToken,
                RefreshToken = newRefreshToken
            };

            return Results.Ok(
                EndpointResponse<RefreshResponse>.Success(
                    response,
                    "Token refreshed successfully"));
        }
    }
}
