namespace Hafizun.Features.Quran.GetAyahs
{
    public sealed class GetAyahsQuery
    {
        public int SurahNumber { get; init; }
        public int StartAyah { get; init; }
        public int EndAyah { get; init; }
    }
}
