using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace Hafizun.Domain.Entities
{
    [Table("quran_pages")]
    public class QuranPage
    {
        [Key]
        [Column("page_number")]
        [DatabaseGenerated(DatabaseGeneratedOption.None)]
        public int PageNumber { get; set; }

        [Column("start_surah")]
        public int StartSurah { get; set; }

        [Column("start_ayah")]
        public int StartAyah { get; set; }

        [Column("end_surah")]
        public int EndSurah { get; set; }

        [Column("end_ayah")]
        public int EndAyah { get; set; }
    }
}
