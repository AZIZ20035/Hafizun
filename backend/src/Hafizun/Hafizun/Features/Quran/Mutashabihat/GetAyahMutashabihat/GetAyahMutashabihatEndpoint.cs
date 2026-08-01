using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Features.Quran.Mutashabihat.Shared;
using Hafizun.Persistence;
using Microsoft.EntityFrameworkCore;
using System.Threading;
using System.Threading.Tasks;

namespace Hafizun.Features.Quran.Mutashabihat.GetAyahMutashabihat
{
    /// <summary>
    /// Minimal API endpoint: GET /api/quran/surahs/{surahNumber}/ayahs/{ayahNumber}/mutashabihat
    ///
    /// Returns all mutashabihat phrases for a specific ayah.
    /// HTTP 404 if the surah/ayah does not exist.
    /// HTTP 200 with empty phrases array when the ayah is valid but has no mutashabihat.
    /// No authentication required.
    /// </summary>
    public class GetAyahMutashabihatEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapGet(
                "api/quran/surahs/{surahNumber:int}/ayahs/{ayahNumber:int}/mutashabihat",
                async (
                    int surahNumber,
                    int ayahNumber,
                    IMutashabihatQueryService queryService,
                    QuranDbContext quranDb,
                    CancellationToken cancellationToken) =>
                {
                    var surah = await quranDb.Surahs
                        .AsNoTracking()
                        .FirstOrDefaultAsync(s => s.Id == surahNumber, cancellationToken);

                    if (surah is null)
                    {
                        return Results.NotFound(
                            EndpointResponse<string>.Failure(
                                "",
                                $"Surah {surahNumber} does not exist.",
                                ErrorCode.NotFound));
                    }

                    var verse = await quranDb.Verses
                        .AsNoTracking()
                        .FirstOrDefaultAsync(v => v.SurahNumber == surahNumber && v.AyahNumber == ayahNumber, cancellationToken);

                    if (verse is null)
                    {
                        return Results.NotFound(
                            EndpointResponse<string>.Failure(
                                "",
                                $"Ayah {surahNumber}:{ayahNumber} does not exist.",
                                ErrorCode.NotFound));
                    }

                    var phrases = await queryService.GetPhrasesForAyahAsync(surahNumber, ayahNumber, cancellationToken);

                    var response = new GetAyahMutashabihatResponse(
                        SurahNumber: surahNumber,
                        SurahNameArabic: surah.NameArabic,
                        AyahNumber: ayahNumber,
                        AyahTextArabic: verse.Text,
                        Phrases: phrases);

                    return Results.Ok(
                        EndpointResponse<GetAyahMutashabihatResponse>.Success(
                            response,
                            phrases.Count == 0
                                ? "No mutashabihat phrases found for this ayah."
                                : $"Found {phrases.Count} mutashabihat phrase(s) for ayah {surahNumber}:{ayahNumber}."));
                })
            .WithTags("Quran")
            .AllowAnonymous()
            .WithSummary("Get mutashabihat phrases for a single ayah")
            .WithDescription(
                "Returns all repeated/matching Quranic phrases (mutashabihat) for the specified ayah. " +
                "Each phrase includes its statistics, source reference, ranges within the requested ayah, " +
                "and all other similar occurrences throughout the Quran.");
        }
    }
}
