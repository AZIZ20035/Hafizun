using Hafizun.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Hafizun.Persistence.Configurations
{
    public class AyahMutashabihatPhraseConfiguration : IEntityTypeConfiguration<AyahMutashabihatPhrase>
    {
        public void Configure(EntityTypeBuilder<AyahMutashabihatPhrase> builder)
        {
            builder.ToTable("AyahMutashabihatPhrases");

            // Composite primary key
            builder.HasKey(l => new { l.SurahNumber, l.AyahNumber, l.PhraseId });

            builder.Property(l => l.SurahNumber).IsRequired();
            builder.Property(l => l.AyahNumber).IsRequired();
            builder.Property(l => l.PhraseId).IsRequired();

            // Index to support fast "all phrases for an ayah" lookups.
            builder.HasIndex(l => new { l.SurahNumber, l.AyahNumber })
                   .HasDatabaseName("IX_AyahMutashabihatPhrases_SurahAyah");

            builder.HasOne(l => l.Phrase)
                   .WithMany(p => p.AyahLinks)
                   .HasForeignKey(l => l.PhraseId)
                   .OnDelete(DeleteBehavior.Cascade);
        }
    }
}
