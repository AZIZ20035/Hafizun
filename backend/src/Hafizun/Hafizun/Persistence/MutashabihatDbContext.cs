using Hafizun.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Persistence
{
    /// <summary>
    /// Separate EF Core DbContext for the mutashabihat.sqlite database.
    /// Deliberately isolated from <see cref="AppDbContext"/> (SQL Server) and
    /// <see cref="QuranDbContext"/> (quran-metadata.sqlite) to avoid cross-DB conflicts.
    /// </summary>
    public class MutashabihatDbContext : DbContext
    {
        public MutashabihatDbContext(DbContextOptions<MutashabihatDbContext> options)
            : base(options)
        {
        }

        public DbSet<MutashabihatPhrase> Phrases { get; set; } = null!;
        public DbSet<MutashabihatPhraseOccurrence> Occurrences { get; set; } = null!;
        public DbSet<AyahMutashabihatPhrase> AyahPhraseLinks { get; set; } = null!;
        public DbSet<QuranPage> QuranPages { get; set; } = null!;

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            // Apply only the mutashabihat-related configurations from this assembly.
            modelBuilder.ApplyConfiguration(new Configurations.MutashabihatPhraseConfiguration());
            modelBuilder.ApplyConfiguration(new Configurations.MutashabihatPhraseOccurrenceConfiguration());
            modelBuilder.ApplyConfiguration(new Configurations.AyahMutashabihatPhraseConfiguration());
            modelBuilder.ApplyConfiguration(new Configurations.QuranPageConfiguration());
        }
    }
}
