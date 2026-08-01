using Hafizun.Persistence;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;

namespace Hafizun.Features.Quran.Mutashabihat.Shared
{
    /// <summary>
    /// Shared read service used by both the single-ayah and page-level endpoints.
    /// Encapsulates all database access against <see cref="MutashabihatDbContext"/>
    /// and prevents N+1 queries by fetching data with set-based queries.
    /// </summary>
    public sealed class MutashabihatQueryService
    {
        private readonly MutashabihatDbContext _db;
        private readonly QuranDbContext _quranDb;

        public MutashabihatQueryService(
            MutashabihatDbContext db,
            QuranDbContext quranDb)
        {
            _db      = db;
            _quranDb = quranDb;
        }

        // ── Validation helpers ───────────────────────────────────────────────────

        /// <summary>
        /// Returns true when the (surahNumber, ayahNumber) is valid according to
        /// the Quran metadata database.
        /// </summary>
        public async Task<bool> AyahExistsAsync(
            int surahNumber,
            int ayahNumber,
            CancellationToken cancellationToken)
        {
            var surah = await _quranDb.Surahs
                .AsNoTracking()
                .FirstOrDefaultAsync(s => s.Id == surahNumber, cancellationToken);

            if (surah is null) return false;
            return ayahNumber >= 1 && ayahNumber <= surah.VersesCount;
        }

        /// <summary>
        /// Returns true when the page number falls within any surah's start–end page range.
        /// Standard Quran: 1–604 pages.
        /// </summary>
        public async Task<bool> PageExistsAsync(
            int pageNumber,
            CancellationToken cancellationToken)
        {
            return await _quranDb.Surahs
                .AsNoTracking()
                .AnyAsync(s => s.StartPage <= pageNumber && s.EndPage >= pageNumber, cancellationToken);
        }

        // ── Single-ayah query ────────────────────────────────────────────────────

        /// <summary>
        /// Returns all phrases for a single ayah together with their full occurrence data.
        /// Uses the AyahMutashabihatPhrase link table for fast initial phrase-ID lookup.
        /// Excludes the requested ayah's own occurrences from <c>SimilarOccurrences</c>.
        /// </summary>
        public async Task<IReadOnlyList<PhraseMutashabihatDto>> GetPhrasesForAyahAsync(
            int surahNumber,
            int ayahNumber,
            CancellationToken cancellationToken)
        {
            // Step 1: get phrase IDs for this ayah from the occurrences table directly.
            var phraseIds = await _db.Occurrences
                .AsNoTracking()
                .Where(o => o.SurahNumber == surahNumber && o.AyahNumber == ayahNumber)
                .Select(o => o.PhraseId)
                .Distinct()
                .ToListAsync(cancellationToken);

            if (phraseIds.Count == 0)
                return Array.Empty<PhraseMutashabihatDto>();

            var phraseMap = await FetchPhrasesWithOccurrencesAsync(phraseIds, cancellationToken);

            var verseKeys = new HashSet<string> { $"{surahNumber}:{ayahNumber}" };
            foreach (var (phrase, occs) in phraseMap.Values)
            {
                verseKeys.Add($"{phrase.SourceSurahNumber}:{phrase.SourceAyahNumber}");
                foreach (var o in occs)
                {
                    verseKeys.Add($"{o.SurahNumber}:{o.AyahNumber}");
                }
            }

            var verseKeysList = verseKeys.ToList();
            var verses = await _quranDb.Verses
                .AsNoTracking()
                .Where(v => verseKeysList.Contains(v.VerseKey))
                .ToDictionaryAsync(v => v.VerseKey, v => v.Text, cancellationToken);

            var surahNames = await _quranDb.Surahs
                .AsNoTracking()
                .ToDictionaryAsync(s => s.Id, s => s.NameArabic, cancellationToken);

            var dtos = new List<PhraseMutashabihatDto>();
            foreach (var pid in phraseIds)
            {
                if (!phraseMap.TryGetValue(pid, out var data))
                    continue;

                var (phrase, allOccurrences) = data;

                // Occurrences in the requested ayah
                var inAyah = allOccurrences
                    .Where(o => o.SurahNumber == surahNumber && o.AyahNumber == ayahNumber)
                    .Select(o => new WordRangeDto(o.FromWordIndex, o.ToWordIndex))
                    .ToList();

                // Similar occurrences: all other ayahs
                var similar = allOccurrences
                    .Where(o => !(o.SurahNumber == surahNumber && o.AyahNumber == ayahNumber))
                    .GroupBy(o => (o.SurahNumber, o.AyahNumber))
                    .OrderBy(g => g.Key.SurahNumber)
                    .ThenBy(g => g.Key.AyahNumber)
                    .Select(g => {
                        var key = $"{g.Key.SurahNumber}:{g.Key.AyahNumber}";
                        verses.TryGetValue(key, out var ayahText);
                        surahNames.TryGetValue(g.Key.SurahNumber, out var sName);
                        return new SimilarOccurrenceDto(
                            g.Key.SurahNumber,
                            sName ?? string.Empty,
                            g.Key.AyahNumber,
                            ayahText ?? string.Empty,
                            g.Select(o => new WordRangeDto(o.FromWordIndex, o.ToWordIndex)).ToList()
                        );
                    })
                    .ToList();

                // Reconstruct phrase text from requested ayah if available
                var reqKey = $"{surahNumber}:{ayahNumber}";
                verses.TryGetValue(reqKey, out var reqAyahText);
                var firstRange = inAyah.FirstOrDefault();
                string phraseTextArabic = "";
                if (firstRange != null)
                {
                    phraseTextArabic = ReconstructPhrase(reqAyahText, firstRange.FromWordIndex, firstRange.ToWordIndex);
                }
                else
                {
                    // fallback to source
                    var srcKey = $"{phrase.SourceSurahNumber}:{phrase.SourceAyahNumber}";
                    verses.TryGetValue(srcKey, out var srcText);
                    phraseTextArabic = ReconstructPhrase(srcText, phrase.SourceFromWordIndex, phrase.SourceToWordIndex);
                }

                // Reconstruct source phrase text
                var sourceKey = $"{phrase.SourceSurahNumber}:{phrase.SourceAyahNumber}";
                verses.TryGetValue(sourceKey, out var sourceAyahText);
                string sourcePhraseTextArabic = ReconstructPhrase(sourceAyahText, phrase.SourceFromWordIndex, phrase.SourceToWordIndex);

                dtos.Add(new PhraseMutashabihatDto(
                    PhraseId: phrase.Id,
                    PhraseTextArabic: phraseTextArabic,
                    Statistics: new PhraseStatisticsDto(phrase.SurahCount, phrase.AyahCount, phrase.TotalOccurrenceCount),
                    Source: new SourceDto(
                        phrase.SourceSurahNumber,
                        phrase.SourceAyahNumber,
                        phrase.SourceFromWordIndex,
                        phrase.SourceToWordIndex,
                        sourcePhraseTextArabic
                    ),
                    OccurrencesInRequestedAyah: inAyah,
                    SimilarOccurrences: similar
                ));
            }

            return dtos;
        }

        // ── Page-level query ─────────────────────────────────────────────────────

        /// <summary>
        /// Returns mutashabihat for every (surah, ayah) pair present in the occurrence data
        /// for surahs that span the given page.
        ///
        /// <remarks>
        /// Because the Quran metadata database does not contain per-ayah page numbers,
        /// this method queries the occurrence table for all (SurahNumber, AyahNumber) pairs
        /// belonging to surahs that span the requested page, then resolves full phrase data
        /// with a single efficient query.
        /// Only ayahs that actually have at least one occurrence are included.
        /// </remarks>
        /// </summary>
        public async Task<IReadOnlyList<(int SurahNumber, string SurahNameArabic, int AyahNumber, string AyahTextArabic, IReadOnlyList<PhraseMutashabihatDto> Phrases)>>
            GetPhrasesForPageAsync(
                int pageNumber,
                CancellationToken cancellationToken)
        {
            // Resolve exact page bounds from the QuranPages metadata table.
            var page = await _db.QuranPages
                .AsNoTracking()
                .FirstOrDefaultAsync(p => p.PageNumber == pageNumber, cancellationToken);

            if (page is null)
                return Array.Empty<(int, string, int, string, IReadOnlyList<PhraseMutashabihatDto>)>();

            // Fetch all occurrence rows within the page range boundaries in one query.
            var pageOccurrences = await _db.Occurrences
                .AsNoTracking()
                .Where(o =>
                    (o.SurahNumber > page.StartSurah && o.SurahNumber < page.EndSurah) ||
                    (o.SurahNumber == page.StartSurah && (page.StartSurah == page.EndSurah ? (o.AyahNumber >= page.StartAyah && o.AyahNumber <= page.EndAyah) : o.AyahNumber >= page.StartAyah)) ||
                    (o.SurahNumber == page.EndSurah && page.StartSurah != page.EndSurah && o.AyahNumber <= page.EndAyah)
                )
                .Select(o => new { o.SurahNumber, o.AyahNumber, o.PhraseId })
                .Distinct()
                .ToListAsync(cancellationToken);

            if (pageOccurrences.Count == 0)
                return Array.Empty<(int, string, int, string, IReadOnlyList<PhraseMutashabihatDto>)>();

            // Group by (surah, ayah) and collect distinct phrase IDs.
            var ayahGroups = pageOccurrences
                .GroupBy(o => (o.SurahNumber, o.AyahNumber))
                .ToList();

            // Collect all unique phrase IDs across the page.
            var allPhraseIds = pageOccurrences.Select(o => o.PhraseId).Distinct().ToList();

            // Fetch all phrase + occurrence data in two queries (no N+1).
            var phraseMap = await FetchPhrasesWithOccurrencesAsync(allPhraseIds, cancellationToken);

            var verseKeys = new HashSet<string>();
            foreach (var group in ayahGroups)
            {
                verseKeys.Add($"{group.Key.SurahNumber}:{group.Key.AyahNumber}");
            }
            foreach (var (phrase, occs) in phraseMap.Values)
            {
                verseKeys.Add($"{phrase.SourceSurahNumber}:{phrase.SourceAyahNumber}");
                foreach (var o in occs)
                {
                    verseKeys.Add($"{o.SurahNumber}:{o.AyahNumber}");
                }
            }

            var verseKeysList = verseKeys.ToList();
            var verses = await _quranDb.Verses
                .AsNoTracking()
                .Where(v => verseKeysList.Contains(v.VerseKey))
                .ToDictionaryAsync(v => v.VerseKey, v => v.Text, cancellationToken);

            var surahNames = await _quranDb.Surahs
                .AsNoTracking()
                .ToDictionaryAsync(s => s.Id, s => s.NameArabic, cancellationToken);

            var results = new List<(int SurahNumber, string SurahNameArabic, int AyahNumber, string AyahTextArabic, IReadOnlyList<PhraseMutashabihatDto> Phrases)>(ayahGroups.Count);

            foreach (var group in ayahGroups.OrderBy(g => g.Key.SurahNumber).ThenBy(g => g.Key.AyahNumber))
            {
                var (surah, ayah) = group.Key;
                var key = $"{surah}:{ayah}";
                verses.TryGetValue(key, out var ayahText);
                surahNames.TryGetValue(surah, out var sName);

                var phraseIdsForAyah = group.Select(l => l.PhraseId).ToList();
                var phrasesList = new List<PhraseMutashabihatDto>();

                foreach (var pid in phraseIdsForAyah)
                {
                    if (!phraseMap.TryGetValue(pid, out var data))
                        continue;

                    var (phrase, allOccurrences) = data;

                    // Occurrences in the requested ayah
                    var inAyah = allOccurrences
                        .Where(o => o.SurahNumber == surah && o.AyahNumber == ayah)
                        .Select(o => new WordRangeDto(o.FromWordIndex, o.ToWordIndex))
                        .ToList();

                    // Similar occurrences: all other ayahs
                    var similar = allOccurrences
                        .Where(o => !(o.SurahNumber == surah && o.AyahNumber == ayah))
                        .GroupBy(o => (o.SurahNumber, o.AyahNumber))
                        .OrderBy(g => g.Key.SurahNumber)
                        .ThenBy(g => g.Key.AyahNumber)
                        .Select(g => {
                            var simKey = $"{g.Key.SurahNumber}:{g.Key.AyahNumber}";
                            verses.TryGetValue(simKey, out var simText);
                            surahNames.TryGetValue(g.Key.SurahNumber, out var simSName);
                            return new SimilarOccurrenceDto(
                                g.Key.SurahNumber,
                                simSName ?? string.Empty,
                                g.Key.AyahNumber,
                                simText ?? string.Empty,
                                g.Select(o => new WordRangeDto(o.FromWordIndex, o.ToWordIndex)).ToList()
                            );
                        })
                        .ToList();

                    // Reconstruct phrase text from requested ayah if available
                    var firstRange = inAyah.FirstOrDefault();
                    string phraseTextArabic = "";
                    if (firstRange != null)
                    {
                        phraseTextArabic = ReconstructPhrase(ayahText, firstRange.FromWordIndex, firstRange.ToWordIndex);
                    }
                    else
                    {
                        // fallback to source
                        var srcKey = $"{phrase.SourceSurahNumber}:{phrase.SourceAyahNumber}";
                        verses.TryGetValue(srcKey, out var srcText);
                        phraseTextArabic = ReconstructPhrase(srcText, phrase.SourceFromWordIndex, phrase.SourceToWordIndex);
                    }

                    // Reconstruct source phrase text
                    var sourceKey = $"{phrase.SourceSurahNumber}:{phrase.SourceAyahNumber}";
                    verses.TryGetValue(sourceKey, out var sourceAyahText);
                    string sourcePhraseTextArabic = ReconstructPhrase(sourceAyahText, phrase.SourceFromWordIndex, phrase.SourceToWordIndex);

                    phrasesList.Add(new PhraseMutashabihatDto(
                        PhraseId: phrase.Id,
                        PhraseTextArabic: phraseTextArabic,
                        Statistics: new PhraseStatisticsDto(phrase.SurahCount, phrase.AyahCount, phrase.TotalOccurrenceCount),
                        Source: new SourceDto(
                            phrase.SourceSurahNumber,
                            phrase.SourceAyahNumber,
                            phrase.SourceFromWordIndex,
                            phrase.SourceToWordIndex,
                            sourcePhraseTextArabic
                        ),
                        OccurrencesInRequestedAyah: inAyah,
                        SimilarOccurrences: similar
                    ));
                }

                results.Add((surah, sName ?? string.Empty, ayah, ayahText ?? string.Empty, phrasesList));
            }

            return results;
        }

        // ── Private helpers ──────────────────────────────────────────────────────

        private static string ReconstructPhrase(string? ayahText, int fromWordIndex, int toWordIndex)
        {
            if (string.IsNullOrWhiteSpace(ayahText)) return string.Empty;

            var words = ayahText.Split(new[] { ' ', '\u00a0' }, StringSplitOptions.RemoveEmptyEntries);
            if (words.Length == 0) return string.Empty;

            int startIdx = Math.Max(0, fromWordIndex - 1);
            int endIdx = Math.Min(words.Length - 1, toWordIndex - 1);

            if (startIdx > endIdx || startIdx >= words.Length)
                return string.Empty;

            return string.Join(" ", words.Skip(startIdx).Take(endIdx - startIdx + 1));
        }

        /// <summary>
        /// Loads all phrases and their occurrences in two DB round-trips.
        /// Returns a dictionary keyed by PhraseId.
        /// </summary>
        private async Task<Dictionary<int, (Domain.Entities.MutashabihatPhrase Phrase,
                                           List<Domain.Entities.MutashabihatPhraseOccurrence> Occurrences)>>
            FetchPhrasesWithOccurrencesAsync(
                List<int> phraseIds,
                CancellationToken cancellationToken)
        {
            // Query 1: phrases
            var phrases = await _db.Phrases
                .AsNoTracking()
                .Where(p => phraseIds.Contains(p.Id))
                .ToListAsync(cancellationToken);

            // Query 2: all occurrences for those phrases
            var occurrences = await _db.Occurrences
                .AsNoTracking()
                .Where(o => phraseIds.Contains(o.PhraseId))
                .ToListAsync(cancellationToken);

            var occurrencesByPhraseId = occurrences
                .GroupBy(o => o.PhraseId)
                .ToDictionary(g => g.Key, g => g.ToList());

            return phrases.ToDictionary(
                p => p.Id,
                p => (p, occurrencesByPhraseId.TryGetValue(p.Id, out var occs) ? occs : new List<Domain.Entities.MutashabihatPhraseOccurrence>()));
        }
    }
}
