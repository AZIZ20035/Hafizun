using Hafizun.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Hafizun.Persistence.Configurations
{
	public class RecitationWordResultConfiguration : IEntityTypeConfiguration<RecitationWordResult>
	{
		public void Configure(EntityTypeBuilder<RecitationWordResult> builder)
		{
			builder.HasKey(w => w.Id);

			builder.Property(w => w.GlobalIndex);
			builder.Property(w => w.PageNumber);
			builder.Property(w => w.SurahNumber);
			builder.Property(w => w.AyahNumber);
			builder.Property(w => w.WordNumber);

			builder.Property(w => w.ExpectedWord)
				.IsRequired()
				.HasMaxLength(200);

			builder.Property(w => w.SpokenWord)
				.HasMaxLength(200);

			builder.Property(w => w.Status)
				.HasConversion<int>();

			builder.HasIndex(w => w.RecitationResultId);
		}
	}
}
