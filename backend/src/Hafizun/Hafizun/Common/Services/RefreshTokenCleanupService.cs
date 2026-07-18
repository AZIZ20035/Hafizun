using Hafizun.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Common.Services
{
    public sealed class RefreshTokenCleanupService : BackgroundService
    {
        private readonly IServiceScopeFactory scopeFactory;
        private readonly ILogger<RefreshTokenCleanupService> logger;

        public RefreshTokenCleanupService(
            IServiceScopeFactory scopeFactory,
            ILogger<RefreshTokenCleanupService> logger)
        {
            this.scopeFactory = scopeFactory;
            this.logger = logger;
        }


        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            while (!stoppingToken.IsCancellationRequested)
            {
                await CleanupAsync(stoppingToken);

                await Task.Delay(TimeSpan.FromHours(24), stoppingToken);
            }
        }


        private async Task CleanupAsync(CancellationToken cancellationToken)
        {
            using var scope = scopeFactory.CreateScope();

            var context = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            var deleted = await context.RefreshTokens
                                .Where(x => x.RevokedOn != null ||
                                       x.ExpiresOn <= DateTime.UtcNow)
                                .ExecuteDeleteAsync(cancellationToken);

            logger.LogInformation("Deleted {Count} inactive refresh tokens.", deleted);
        }
    }
}
