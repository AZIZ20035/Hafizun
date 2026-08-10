namespace Hafizun.Features.Quran.Mutashabihat.Shared
{
    // ── Shared DTOs used by both endpoints ──────────────────────────────────────

    public record WordRangeDto(int FromWordIndex, int ToWordIndex);

    public record SourceDto(
        int SurahNumber,
        int AyahNumber,
        int FromWordIndex,
        int ToWordIndex,
        string SourcePhraseTextArabic);

    public record PhraseStatisticsDto(
        int SurahCount,
        int AyahCount,
        int TotalOccurrenceCount);

    public record SimilarOccurrenceDto(
        int SurahNumber,
        string SurahNameArabic,
        int AyahNumber,
        string AyahTextArabic,
        IReadOnlyList<WordRangeDto> Ranges);

    /// <summary>
    /// Full DTO for a single phrase as returned inside an ayah-level response.
    /// </summary>
    public record PhraseMutashabihatDto(
        int PhraseId,
        string PhraseTextArabic,
        PhraseStatisticsDto Statistics,
        SourceDto Source,
        IReadOnlyList<WordRangeDto> OccurrencesInRequestedAyah,
        IReadOnlyList<SimilarOccurrenceDto> SimilarOccurrences);
}
