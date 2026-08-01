using Hafizun.Features.Quran.Mutashabihat.Shared;

namespace Hafizun.Features.Quran.Mutashabihat.GetPageMutashabihat
{
    /// <summary>
    /// Per-ayah entry inside the page-level response.
    /// </summary>
    public record AyahMutashabihatEntry(
        int SurahNumber,
        string SurahNameArabic,
        int AyahNumber,
        string AyahTextArabic,
        IReadOnlyList<PhraseMutashabihatDto> Phrases);

    /// <summary>
    /// Response DTO returned by GET /api/quran/pages/{pageNumber}/mutashabihat
    /// </summary>
    public record GetPageMutashabihatResponse(
        int PageNumber,
        IReadOnlyList<AyahMutashabihatEntry> Ayahs);
}
