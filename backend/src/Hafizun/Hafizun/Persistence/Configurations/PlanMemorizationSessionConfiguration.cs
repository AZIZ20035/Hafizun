using Hafizun.Domain.Entities;
using Hafizun.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using System.Text.Json;

namespace Hafizun.Persistence.Configurations
{
    public class PlanMemorizationSessionConfiguration : IEntityTypeConfiguration<PlanMemorizationSession>
    {
        public void Configure(EntityTypeBuilder<PlanMemorizationSession> builder)
        {
            builder.HasKey(s => s.Id);

            builder.Property(s => s.PlanId)
                   .IsRequired();

            builder.Property(s => s.OrderIndex)
                   .IsRequired();

            builder.Property(s => s.Status)
                   .IsRequired()
                   .HasConversion<string>();

            builder.Property(s => s.CompletedAt);

            // JSON-backed List<int> Pages
            builder.Property(s => s.Pages)
                   .HasConversion(
                       v => JsonSerializer.Serialize(v, (JsonSerializerOptions?)null),
                       v => JsonSerializer.Deserialize<List<int>>(v, (JsonSerializerOptions?)null) ?? new List<int>())
                   .Metadata.SetValueComparer(new ValueComparer<List<int>>(
                       (a, b) => a != null && b != null && a.SequenceEqual(b),
                       c => c.Aggregate(0, (acc, v) => HashCode.Combine(acc, v)),
                       c => c.ToList()));

            builder.Property(s => s.IsDeleted)
                   .IsRequired()
                   .HasDefaultValue(false);

            builder.Property(s => s.DeletedAt);

            builder.HasIndex(s => s.PlanId);
            builder.HasIndex(s => new { s.PlanId, s.OrderIndex }).IsUnique();
        }
    }
}
