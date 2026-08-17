using Hafizun.Domain.Entities;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Persistence
{
	public class AppDbContext : IdentityDbContext<AppUser>
	{

        public AppDbContext(DbContextOptions<AppDbContext> options)
                : base(options){}

        protected override void OnConfiguring(DbContextOptionsBuilder optionsBuilder)
        {
            base.OnConfiguring(optionsBuilder);
            optionsBuilder.ConfigureWarnings(w => w.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.RelationalEventId.PendingModelChangesWarning));
        }


        protected override void OnModelCreating(ModelBuilder builder)
        {
            base.OnModelCreating(builder);

            builder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);
        }

        public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
        public DbSet<Plan> Plans => Set<Plan>();

        public DbSet<PlanMemorizationSession> PlanMemorizationSessions => Set<PlanMemorizationSession>();

        public DbSet<PlanReviewTask> PlanReviewTasks => Set<PlanReviewTask>();
        public DbSet<RecitationResult> RecitationResults => Set<RecitationResult>();
        public DbSet<RecitationWordResult> RecitationWordResults => Set<RecitationWordResult>();
        public DbSet<Report> Reports => Set<Report>();
        public DbSet<GeneralReport> GeneralReports => Set<GeneralReport>();
	}
}
