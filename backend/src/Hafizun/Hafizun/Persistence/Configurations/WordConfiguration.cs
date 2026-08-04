using Hafizun.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Hafizun.Persistence.Configurations
{
    public class WordConfiguration : IEntityTypeConfiguration<Word>
    {
        public void Configure(EntityTypeBuilder<Word> builder)
        {
            builder.ToTable("word");
            
            builder.HasKey(w => w.Id);

            builder.Property(x => x.Id)
                .HasColumnName("id");

            builder.Property(x => x.Location)
                .HasColumnName("location");

            builder.Property(x => x.Surah)
                .HasColumnName("surah");

            builder.Property(x => x.Ayah)
                .HasColumnName("ayah");

            builder.Property(x => x.WordNumber)
                .HasColumnName("word");
            
            builder.Property(x => x.Text)
                .HasColumnName("text");

            builder.HasIndex(x => new
            {
                x.Surah,
                x.Ayah,
                x.WordNumber
            });
        }
    }
}
