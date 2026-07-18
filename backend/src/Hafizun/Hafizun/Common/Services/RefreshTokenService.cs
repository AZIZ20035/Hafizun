using Hafizun.Common.Contracts;
using Hafizun.Domain.Entities;
using Hafizun.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Common.Services
{
    public class RefreshTokenService : IRefreshTokenService
    {
        private readonly AppDbContext context;

        public RefreshTokenService(AppDbContext context)
        {
            this.context = context;
        }
        public async Task RevokeAllUserTokensAsync(string userId)
        {
            var userTokens = await context.RefreshTokens
                    .Where(r => r.UserId == userId &&
                            r.RevokedOn == null &&
                            r.ExpiresOn >= DateTime.UtcNow)
                    .ToListAsync();

            foreach (var token in userTokens)
            {
                token.RevokedOn = DateTime.UtcNow;
            }

            await context.SaveChangesAsync();
        }
    }
}
