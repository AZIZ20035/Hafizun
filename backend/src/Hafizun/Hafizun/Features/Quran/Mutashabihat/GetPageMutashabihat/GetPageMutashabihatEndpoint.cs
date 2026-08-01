using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Features.Quran.Mutashabihat.Shared;
using System.Threading;
using System.Threading.Tasks;

namespace Hafizun.Features.Quran.Mutashabihat.GetPageMutashabihat
{
    /// <summary>
    /// Minimal API endpoint: GET /api/quran/pages/{pageNumber}/mutashabihat
    ///
    /// Returns mutashabihat phrases for all ayahs on a Quran page.
    /// HTTP 404 if the page number is outside the valid Quran page range.
    /// Grouped by ayah; ayahs with no phrases have an empty phrases array.
    /// </summary>
    public class GetPageMutashabihatEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapGet(
                "api/quran/pages/{pageNumber:int}/mutashabihat",
                async (
                    int pageNumber,
                    IMutashabihatQueryService queryService,
                    CancellationToken cancellationToken) =>
                {
                    // Validate page exists in Quran metadata.
                    var pageExists = await queryService.PageExistsAsync(pageNumber, cancellationToken);
                    if (!pageExists)
                    {
                        return Results.NotFound(
                            EndpointResponse<string>.Failure(
                                "",
                                $"Page {pageNumber} does not exist in the Quran.",
                                ErrorCode.NotFound));
                    }

                    var ayahData = await queryService.GetPhrasesForPageAsync(pageNumber, cancellationToken);

                    var ayahEntries = ayahData
                        .Select(x => new AyahMutashabihatEntry(
                            SurahNumber: x.SurahNumber,
                            SurahNameArabic: x.SurahNameArabic,
                            AyahNumber: x.AyahNumber,
                            AyahTextArabic: x.AyahTextArabic,
                            Phrases: x.Phrases))
                        .ToList();

                    var response = new GetPageMutashabihatResponse(pageNumber, ayahEntries);

                    return Results.Ok(
                        EndpointResponse<GetPageMutashabihatResponse>.Success(
                            response,
                            $"Found {ayahEntries.Count} ayah(s) with mutashabihat on page {pageNumber}."));
                })
            .WithTags("Quran")
            .AllowAnonymous()
            .WithSummary("Get mutashabihat phrases for all ayahs on a Quran page")
            .WithDescription(
                "Returns all repeated/matching Quranic phrases (mutashabihat) grouped by ayah " +
                "for the specified page. Results are ordered by surah then ayah number.");
        }
    }
}
