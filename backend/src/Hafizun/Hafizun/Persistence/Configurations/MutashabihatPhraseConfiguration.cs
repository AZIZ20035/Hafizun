using Hafizun.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Hafizun.Persistence.Configurations
{
    public class MutashabihatPhraseConfiguration : IEntityTypeConfiguration<MutashabihatPhrase>
    {
        public void Configure(EntityTypeBuilder<MutashabihatPhrase> builder)
        {
            builder.ToTable("MutashabihatPhrases");

            // Id comes from JSON, must NOT be database-generated.
            builder.HasKey(p => p.Id);
            builder.Property(p => p.Id)
                   .ValueGeneratedNever();

            builder.Property(p => p.SurahCount).IsRequired();
            builder.Property(p => p.AyahCount).IsRequired();
            builder.Property(p => p.TotalOccurrenceCount).IsRequired();

            builder.Property(p => p.SourceSurahNumber).IsRequired();
            builder.Property(p => p.SourceAyahNumber).IsRequired();
            builder.Property(p => p.SourceFromWordIndex).IsRequired();
            builder.Property(p => p.SourceToWordIndex).IsRequired();

            // Index to speed up source-location lookups.
            builder.HasIndex(p => new { p.SourceSurahNumber, p.SourceAyahNumber })
                   .HasDatabaseName("IX_MutashabihatPhrases_SourceSurahAyah");

            builder.HasMany(p => p.Occurrences)
                   .WithOne(o => o.Phrase)
                   .HasForeignKey(o => o.PhraseId)
                   .OnDelete(DeleteBehavior.Cascade);

            builder.HasMany(p => p.AyahLinks)
                   .WithOne(l => l.Phrase)
                   .HasForeignKey(l => l.PhraseId)
                   .OnDelete(DeleteBehavior.Cascade);
        }
    }
}
