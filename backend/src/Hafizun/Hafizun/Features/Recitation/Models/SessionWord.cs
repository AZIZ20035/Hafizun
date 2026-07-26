namespace Hafizun.Features.FreeRecitation.Models
{
    public sealed class SessionWord
    {
        public int GlobalIndex { get; set; }
        public int SurahNumber { get; set; }
        public int AyahNumber { get; set; }
        public int WordNumber { get; set; }
        public string Text { get; set; }
    }
}
