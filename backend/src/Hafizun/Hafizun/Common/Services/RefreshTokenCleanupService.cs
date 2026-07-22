using Hafizun.Persistence;
using Microsoft.Data.SqlClient;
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
                try
                {
                    await CleanupAsync(stoppingToken);
                }
                catch (SqlException ex)
                {
                    logger.LogWarning(ex, "Database unavailable. Retrying later.");
                }
                catch (Exception ex)
                {
                    logger.LogError(ex, "Unexpected cleanup error.");
                }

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
