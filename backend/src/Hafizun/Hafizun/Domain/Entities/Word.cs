using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace Hafizun.Domain.Entities
{
    public class Word
    {
        public int Id { get; set; }
        public string Location { get; set; } = string.Empty;
        public int Surah { get; set; }
        public int Ayah { get; set; }
        public int WordNumber { get; set; }
        public string Text { get; set; } = string.Empty;
    }
}
