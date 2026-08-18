using Hafizun.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Hafizun.Persistence.Configurations
{
    public class ReportConfiguration : IEntityTypeConfiguration<Report>
    {
        public void Configure(EntityTypeBuilder<Report> builder)
        {
            builder.HasKey(r => r.Id);

            builder.Property(r => r.PlanId)
                   .IsRequired();

            builder.Property(r => r.Summary)
                   .IsRequired();


            builder.HasOne(r => r.Plan)
                   .WithMany(p => p.Reports)
                   .HasForeignKey(r => r.PlanId)
                   .OnDelete(DeleteBehavior.Cascade);

            builder.HasOne(r => r.RecitationResult)
                   .WithMany()
                   .HasForeignKey(r => r.RecitationResultId)
                   .OnDelete(DeleteBehavior.SetNull);
        }
    }
}
