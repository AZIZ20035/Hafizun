using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace Hafizun.Domain.Entities
{
	[Table("juz")]
	public class Juz
	{
		[Key]
		[Column("juz_number")]
		public int JuzNumber { get; set; }

		[Column("verses_count")]
		public int VersesCount { get; set; }

		[Column("first_verse_key")]
		public string FirstVerseKey { get; set; } = string.Empty;

		[Column("last_verse_key")]
		public string LastVerseKey { get; set; } = string.Empty;

		[Column("verse_mapping")]
		public string VerseMapping { get; set; } = string.Empty;

		[Column("start_page")]
		public int StartPage { get; set; }

		[Column("page_count")]
		public int PageCount { get; set; }

		[Column("end_page")]
		public int EndPage { get; set; }

		[Column("juz_name_en")]
		public string JuzNameEn { get; set; } = string.Empty;

		[Column("juz_name_ar")]
		public string JuzNameAr { get; set; } = string.Empty;

		[Column("juz_title_ar")]
		public string JuzTitleAr { get; set; } = string.Empty;

		[Column("juz_title_en")]
		public string JuzTitleEn { get; set; } = string.Empty;
	}
}
