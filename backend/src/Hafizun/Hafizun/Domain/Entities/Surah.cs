using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace Hafizun.Domain.Entities
{
	[Table("surah")]
	public class Surah
	{
		[Key]
		[Column("id")]
		public int Id { get; set; }

		[Column("name")]
		public string Name { get; set; } = string.Empty;

		[Column("name_simple")]
		public string NameSimple { get; set; } = string.Empty;

		[Column("name_arabic")]
		public string NameArabic { get; set; } = string.Empty;

		[Column("revelation_order")]
		public int RevelationOrder { get; set; }

		[Column("revelation_place")]
		public string RevelationPlace { get; set; } = string.Empty;

		[Column("verses_count")]
		public int VersesCount { get; set; }

		[Column("bismillah_pre")]
		public int BismillahPre { get; set; }

		[Column("start_page")]
		public int StartPage { get; set; }

		[Column("end_page")]
		public int EndPage { get; set; }

		[Column("page_count")]
		public int PageCount { get; set; }
	}
}
