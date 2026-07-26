namespace Hafizun.Features.Quran.GetAyahs
{
    public class GetAyahsResponse
    {
        public int AyahNumber { get; set; }
        public IReadOnlyList<WordResponse> Words { get; set; }
    }

    public class WordResponse
    {
        public int WordNumber { get; set; }
        public string Text { get; set; }
    }
}
