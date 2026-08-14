using Hafizun.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Persistence
{
	public class ImlaeiDbContext : DbContext
	{
		public ImlaeiDbContext(DbContextOptions<ImlaeiDbContext> options)
			: base(options)
		{
		}

		public DbSet<ImlaeiWord> Words { get; set; }

		protected override void OnModelCreating(ModelBuilder modelBuilder)
		{
			base.OnModelCreating(modelBuilder);
			modelBuilder.Entity<ImlaeiWord>(entity =>
			{
				entity.ToTable("words");
				entity.HasKey(e => e.Id);
				entity.Property(e => e.Id).HasColumnName("id");
				entity.Property(e => e.Location).HasColumnName("location");
				entity.Property(e => e.Surah).HasColumnName("surah");
				entity.Property(e => e.Ayah).HasColumnName("ayah");
				entity.Property(e => e.WordNumber).HasColumnName("word");
				entity.Property(e => e.Text).HasColumnName("text");
			});
		}
	}
}
