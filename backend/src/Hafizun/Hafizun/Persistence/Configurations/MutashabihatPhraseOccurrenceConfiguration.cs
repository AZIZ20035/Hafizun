using Hafizun.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Hafizun.Persistence.Configurations
{
    public class MutashabihatPhraseOccurrenceConfiguration : IEntityTypeConfiguration<MutashabihatPhraseOccurrence>
    {
        public void Configure(EntityTypeBuilder<MutashabihatPhraseOccurrence> builder)
        {
            builder.ToTable("MutashabihatPhraseOccurrences");

            builder.HasKey(o => o.Id);
            builder.Property(o => o.Id)
                   .ValueGeneratedOnAdd();

            builder.Property(o => o.PhraseId).IsRequired();
            builder.Property(o => o.SurahNumber).IsRequired();
            builder.Property(o => o.AyahNumber).IsRequired();
            builder.Property(o => o.FromWordIndex).IsRequired();
            builder.Property(o => o.ToWordIndex).IsRequired();

            // Unique constraint: prevent duplicate import rows.
            builder.HasIndex(o => new { o.PhraseId, o.SurahNumber, o.AyahNumber, o.FromWordIndex, o.ToWordIndex })
                   .IsUnique()
                   .HasDatabaseName("UX_MutashabihatPhraseOccurrences_Dedup");

            // Index for the main ayah-lookup path.
            builder.HasIndex(o => new { o.SurahNumber, o.AyahNumber })
                   .HasDatabaseName("IX_MutashabihatPhraseOccurrences_SurahAyah");

            builder.HasIndex(o => o.PhraseId)
                   .HasDatabaseName("IX_MutashabihatPhraseOccurrences_PhraseId");
        }
    }
}
