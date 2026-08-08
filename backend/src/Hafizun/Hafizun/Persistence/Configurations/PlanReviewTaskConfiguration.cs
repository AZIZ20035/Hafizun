using Hafizun.Domain.Entities;
using Hafizun.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using System.Text.Json;

namespace Hafizun.Persistence.Configurations
{
    public class PlanReviewTaskConfiguration : IEntityTypeConfiguration<PlanReviewTask>
    {
        public void Configure(EntityTypeBuilder<PlanReviewTask> builder)
        {
            builder.HasKey(r => r.Id);

            builder.Property(r => r.PlanId)
                   .IsRequired();

            builder.Property(r => r.OrderIndex)
                   .IsRequired();

            builder.Property(r => r.ReviewType)
                   .IsRequired()
                   .HasConversion<string>();

            builder.Property(r => r.Status)
                   .IsRequired()
                   .HasConversion<string>();

            builder.Property(r => r.CompletedAt);

            // JSON-backed List<int> Pages
            builder.Property(r => r.Pages)
                   .HasConversion(
                       v => JsonSerializer.Serialize(v, (JsonSerializerOptions?)null),
                       v => JsonSerializer.Deserialize<List<int>>(v, (JsonSerializerOptions?)null) ?? new List<int>())
                   .Metadata.SetValueComparer(new ValueComparer<List<int>>(
                       (a, b) => a != null && b != null && a.SequenceEqual(b),
                       c => c.Aggregate(0, (acc, v) => HashCode.Combine(acc, v)),
                       c => c.ToList()));

            builder.Property(r => r.IsDeleted)
                   .IsRequired()
                   .HasDefaultValue(false);

            builder.Property(r => r.DeletedAt);

            builder.HasIndex(r => r.PlanId);
            builder.HasIndex(r => new { r.PlanId, r.OrderIndex }).IsUnique();
        }
    }
}
