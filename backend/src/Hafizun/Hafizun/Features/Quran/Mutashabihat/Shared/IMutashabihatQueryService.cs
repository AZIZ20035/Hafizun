using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;

namespace Hafizun.Features.Quran.Mutashabihat.Shared
{
    public interface IMutashabihatQueryService
    {
        Task<bool> AyahExistsAsync(int surahNumber, int ayahNumber, CancellationToken cancellationToken);
        Task<bool> PageExistsAsync(int pageNumber, CancellationToken cancellationToken);
        Task<IReadOnlyList<PhraseMutashabihatDto>> GetPhrasesForAyahAsync(int surahNumber, int ayahNumber, CancellationToken cancellationToken);
        Task<IReadOnlyList<(int SurahNumber, string SurahNameArabic, int AyahNumber, string AyahTextArabic, IReadOnlyList<PhraseMutashabihatDto> Phrases)>> GetPhrasesForPageAsync(int pageNumber, CancellationToken cancellationToken);
    }
}
