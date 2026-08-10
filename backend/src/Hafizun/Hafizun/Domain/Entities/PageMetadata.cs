using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace Hafizun.Domain.Entities
{
	[Table("page_metadata")]
	public class PageMetadata
	{
		[Key]
		[Column("page_number")]
		public int PageNumber { get; set; }

		[Column("surah_number")]
		public int SurahNumber { get; set; }

		[Column("first_word_id")]
		public int FirstWordId { get; set; }

		[Column("last_word_id")]
		public int? LastWordId { get; set; }

		[Column("line_count")]
		public int LineCount { get; set; }

		[Column("ayah_count")]
		public int AyahCount { get; set; }

		[Column("has_basmallah")]
		public int HasBasmallah { get; set; }

		[Column("has_surah_name")]
		public int HasSurahName { get; set; }
	}
}
