using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace Hafizun.Domain.Entities
{
    [Table("verses")]
    public class QuranVerse
    {
        [Key]
        [Column("id")]
        public int Id { get; set; }

        [Column("surah_number")]
        public int SurahNumber { get; set; }

        [Column("ayah_number")]
        public int AyahNumber { get; set; }

        [Column("verse_key")]
        public string VerseKey { get; set; } = string.Empty;

        [Column("words_count")]
        public int WordsCount { get; set; }

        [Column("text")]
        public string Text { get; set; } = string.Empty;
    }
}
