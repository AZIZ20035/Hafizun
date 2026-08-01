using Hafizun.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Persistence
{
	public class QuranDbContext : DbContext
	{
		public QuranDbContext(DbContextOptions<QuranDbContext> options)
			: base(options)
		{
		}

		public DbSet<Juz> Juzs { get; set; }
		public DbSet<Surah> Surahs { get; set; }
		public DbSet<QuranVerse> Verses { get; set; }

		protected override void OnModelCreating(ModelBuilder modelBuilder)
		{
			base.OnModelCreating(modelBuilder);

			modelBuilder.Entity<Juz>().HasKey(j => j.JuzNumber);
			modelBuilder.Entity<Surah>().HasKey(s => s.Id);
			modelBuilder.Entity<QuranVerse>().HasKey(v => v.Id);
		}
	}
}
