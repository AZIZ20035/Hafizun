using Hafizun.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Hafizun.Persistence.Configurations
{
	public class RecitationResultConfiguration : IEntityTypeConfiguration<RecitationResult>
	{
		public void Configure(EntityTypeBuilder<RecitationResult> builder)
		{
			builder.HasKey(r => r.Id);

			builder.Property(r => r.UserId)
				.IsRequired()
				.HasMaxLength(450);

			builder.Property(r => r.AccuracyPercentage);
			builder.Property(r => r.TotalWords);
			builder.Property(r => r.CorrectWords);
			builder.Property(r => r.MistakeCount);
			builder.Property(r => r.DurationTicks);
			builder.Property(r => r.StartedAt);
			builder.Property(r => r.CompletedAt);

			builder.HasIndex(r => r.UserId);
			builder.HasIndex(r => r.PlanMemorizationSessionId);
			builder.HasIndex(r => r.PlanReviewTaskId);

			builder.HasOne(r => r.MemorizationSession)
				.WithMany()
				.HasForeignKey(r => r.PlanMemorizationSessionId)
				.OnDelete(DeleteBehavior.SetNull);

			builder.HasOne(r => r.ReviewTask)
				.WithMany()
				.HasForeignKey(r => r.PlanReviewTaskId)
				.OnDelete(DeleteBehavior.SetNull);

			builder.HasOne(r => r.Report)
				.WithMany()
				.HasForeignKey(r => r.ReportId)
				.OnDelete(DeleteBehavior.SetNull);

			builder.HasOne(r => r.User)
				.WithMany()
				.HasForeignKey(r => r.UserId)
				.OnDelete(DeleteBehavior.Cascade);

			builder.HasMany(r => r.WordResults)
				.WithOne(w => w.RecitationResult)
				.HasForeignKey(w => w.RecitationResultId)
				.OnDelete(DeleteBehavior.Cascade);
		}
	}
}
