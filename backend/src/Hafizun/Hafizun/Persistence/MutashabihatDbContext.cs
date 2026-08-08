using Hafizun.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Persistence
{
    public class MutashabihatDbContext : DbContext
    {
        public MutashabihatDbContext(DbContextOptions<MutashabihatDbContext> options) : base(options)
        {
        }

        public DbSet<MutashabihatPhrase> Phrases { get; set; } = null!;
        public DbSet<MutashabihatPhraseOccurrence> Occurrences { get; set; } = null!;
        public DbSet<AyahMutashabihatPhrase> AyahPhraseLinks { get; set; } = null!;
        public DbSet<QuranPage> QuranPages { get; set; } = null!;

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            modelBuilder.ApplyConfiguration(new Configurations.MutashabihatPhraseConfiguration());
            modelBuilder.ApplyConfiguration(new Configurations.MutashabihatPhraseOccurrenceConfiguration());
            modelBuilder.ApplyConfiguration(new Configurations.AyahMutashabihatPhraseConfiguration());
            modelBuilder.ApplyConfiguration(new Configurations.QuranPageConfiguration());
        }
    }
}
