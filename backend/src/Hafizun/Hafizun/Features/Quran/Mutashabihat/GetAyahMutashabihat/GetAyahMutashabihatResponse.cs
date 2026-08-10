using Hafizun.Features.Quran.Mutashabihat.Shared;

namespace Hafizun.Features.Quran.Mutashabihat.GetAyahMutashabihat
{
    /// <summary>
    /// Response DTO returned by GET /api/quran/surahs/{surahNumber}/ayahs/{ayahNumber}/mutashabihat
    /// </summary>
    public record GetAyahMutashabihatResponse(
        int SurahNumber,
        string SurahNameArabic,
        int AyahNumber,
        string AyahTextArabic,
        IReadOnlyList<PhraseMutashabihatDto> Phrases);
}
