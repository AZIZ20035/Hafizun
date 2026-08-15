using Hafizun.Domain.Entities;
using Hafizun.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using System.Text.Json;

namespace Hafizun.Persistence.Configurations
{
    public class PlanConfiguration : IEntityTypeConfiguration<Plan>
    {
        public void Configure(EntityTypeBuilder<Plan> builder)
        {
            builder.HasKey(p => p.Id);

            builder.Property(p => p.PlanName)
                   .IsRequired()
                   .HasMaxLength(200);

            builder.Property(p => p.UserId)
                   .IsRequired();

            builder.Property(p => p.PagesCountPerSession)
                   .IsRequired();

            builder.Property(p => p.Status)
                   .IsRequired()
                   .HasConversion<string>();

            builder.Property(p => p.CreatedAt)
                   .IsRequired();

            builder.Property(p => p.NextGenerationDate)
                   .IsRequired();

            builder.Property(p => p.UpdatedAt)
                   .IsRequired();

            // JSON-backed List<Day> for memorization session days
            builder.Property(p => p.MemorizationSessionDays)
                   .HasConversion(
                       v => JsonSerializer.Serialize(v, (JsonSerializerOptions?)null),
                       v => JsonSerializer.Deserialize<List<Day>>(v, (JsonSerializerOptions?)null) ?? new List<Day>())
                   .Metadata.SetValueComparer(new ValueComparer<List<Day>>(
                       (a, b) => a != null && b != null && a.SequenceEqual(b),
                       c => c.Aggregate(0, (acc, v) => HashCode.Combine(acc, v.GetHashCode())),
                       c => c.ToList()));

            // JSON-backed List<int> collections
            var intListConverter = new Microsoft.EntityFrameworkCore.Storage.ValueConversion.ValueConverter<List<int>, string>(
                v => JsonSerializer.Serialize(v, (JsonSerializerOptions?)null),
                v => JsonSerializer.Deserialize<List<int>>(v, (JsonSerializerOptions?)null) ?? new List<int>());

            var intListComparer = new ValueComparer<List<int>>(
                (a, b) => a != null && b != null && a.SequenceEqual(b),
                c => c.Aggregate(0, (acc, v) => HashCode.Combine(acc, v)),
                c => c.ToList());

            builder.Property(p => p.MemorizationSurahIds)
                   .HasConversion(intListConverter)
                   .Metadata.SetValueComparer(intListComparer);

            builder.Property(p => p.MemorizationJuzNumbers)
                   .HasConversion(intListConverter)
                   .Metadata.SetValueComparer(intListComparer);

            builder.Property(p => p.MemorizationPageNumbers)
                   .HasConversion(intListConverter)
                   .Metadata.SetValueComparer(intListComparer);

            builder.Property(p => p.ReviewSurahIds)
                   .HasConversion(intListConverter)
                   .Metadata.SetValueComparer(intListComparer);

            builder.Property(p => p.ReviewJuzNumbers)
                   .HasConversion(intListConverter)
                   .Metadata.SetValueComparer(intListComparer);

            builder.Property(p => p.ReviewPageNumbers)
                   .HasConversion(intListConverter)
                   .Metadata.SetValueComparer(intListComparer);

            // Relationship: Plan -> AppUser
            builder.HasOne(p => p.User)
                   .WithMany()
                   .HasForeignKey(p => p.UserId)
                   .OnDelete(DeleteBehavior.Cascade);

            // Relationship: Plan -> MemorizationSessions
            builder.HasMany(p => p.MemorizationSessions)
                   .WithOne(s => s.Plan)
                   .HasForeignKey(s => s.PlanId)
                   .OnDelete(DeleteBehavior.Cascade);

            // Relationship: Plan -> ReviewTasks
            builder.HasMany(p => p.ReviewTasks)
                   .WithOne(r => r.Plan)
                   .HasForeignKey(r => r.PlanId)
                   .OnDelete(DeleteBehavior.Cascade);

            // Relationship: Plan -> Reports
            builder.HasMany(p => p.Reports)
                   .WithOne(r => r.Plan)
                   .HasForeignKey(r => r.PlanId)
                   .OnDelete(DeleteBehavior.Cascade);
            builder.Property(p => p.IsDeleted)
                   .IsRequired()
                   .HasDefaultValue(false);

            builder.Property(p => p.DeletedAt);

            // ConsecutiveAbsenceBalance: default 0 for existing rows migrated without this column
            builder.Property(p => p.ConsecutiveAbsenceBalance)
                   .IsRequired()
                   .HasDefaultValue(0);

            builder.HasIndex(p => p.UserId);
            builder.HasIndex(p => p.NextGenerationDate);
        }
    }
}
