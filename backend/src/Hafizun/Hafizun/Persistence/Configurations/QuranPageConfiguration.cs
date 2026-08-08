using Hafizun.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Hafizun.Persistence.Configurations
{
    public class QuranPageConfiguration : IEntityTypeConfiguration<QuranPage>
    {
        public void Configure(EntityTypeBuilder<QuranPage> builder)
        {
            builder.ToTable("QuranPages");

            builder.HasKey(p => p.PageNumber);

            builder.Property(p => p.PageNumber).ValueGeneratedNever().IsRequired();
            builder.Property(p => p.StartSurah).IsRequired();
            builder.Property(p => p.StartAyah).IsRequired();
            builder.Property(p => p.EndSurah).IsRequired();
            builder.Property(p => p.EndAyah).IsRequired();
        }
    }
}
