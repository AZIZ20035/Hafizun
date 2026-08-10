using Hafizun.Common.Options;
using Hafizun.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using System.Text.Json;

namespace Hafizun.Persistence
{
    /// <summary>
    /// Idempotent seeder that imports phrases.json and phrase_verses.json
    /// into <c>Persistence/mutashabihat.sqlite</c>.
    ///
    /// Rules:
    ///  - Applies pending migrations on every call (creates DB if missing).
    ///  - Skips inserting when the Phrases table already contains rows.
    ///  - Fails with a clear error when JSON files are missing and DB is empty.
    ///  - Uses batched inserts to stay efficient with large datasets.
    /// </summary>
    public sealed class MutashabihatDataSeeder
    {
        private readonly MutashabihatDbContext _db;
        private readonly MutashabihatOptions _options;
        private readonly ILogger<MutashabihatDataSeeder> _logger;

        public MutashabihatDataSeeder(
            MutashabihatDbContext db,
            IOptions<MutashabihatOptions> options,
            ILogger<MutashabihatDataSeeder> logger)
        {
            _db = db;
            _options = options.Value;
            _logger = logger;
        }

        public async Task SeedAsync(CancellationToken cancellationToken = default)
        {
            // Apply pending migrations (creates the DB file if it does not exist).
            await _db.Database.MigrateAsync(cancellationToken);

            // Seed pages table if it is empty.
            if (!await _db.QuranPages.AnyAsync(cancellationToken))
            {
                await SeedQuranPagesAsync(cancellationToken);
            }

            // Idempotency check — skip if already seeded.
            if (await _db.Phrases.AnyAsync(cancellationToken))
            {
                _logger.LogInformation("Mutashabihat: database already seeded, skipping import.");
                return;
            }

            var sourceDir    = _options.SourceDirectory;
            var phrasesPath  = Path.Combine(sourceDir, "phrases.json");
            var versesPath   = Path.Combine(sourceDir, "phrase_verses.json");

            if (!File.Exists(phrasesPath) || !File.Exists(versesPath))
            {
                var msg = $"Mutashabihat seed failed: source JSON files not found in '{sourceDir}'. " +
                          "Ensure phrases.json and phrase_verses.json exist and that the " +
                          "'Mutashabihat:SourceDirectory' setting is correct.";
                _logger.LogError("{Message}", msg);
                throw new InvalidOperationException(msg);
            }

            _logger.LogInformation("Mutashabihat: importing from '{SourceDir}'.", sourceDir);

            // ── 1. Parse phrases.json ──────────────────────────────────────────────
            var phrasesJson = await File.ReadAllTextAsync(phrasesPath, cancellationToken);
            var phrasesRaw = JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(phrasesJson)
                ?? throw new InvalidOperationException("phrases.json deserialised to null.");

            var phrases     = new List<MutashabihatPhrase>(phrasesRaw.Count);
            var occurrences = new List<MutashabihatPhraseOccurrence>(phrasesRaw.Count * 5);

            foreach (var (phraseIdStr, phraseEl) in phrasesRaw)
            {
                if (!int.TryParse(phraseIdStr, out var phraseId))
                {
                    _logger.LogWarning("Mutashabihat: skipping non-integer phrase key '{Key}'.", phraseIdStr);
                    continue;
                }

                var sourceEl = phraseEl.GetProperty("source");
                var sourceKey = sourceEl.GetProperty("key").GetString();

                if (!TryParseAyahKey(sourceKey, out var srcSurah, out var srcAyah))
                {
                    _logger.LogWarning(
                        "Mutashabihat: phrase {PhraseId} has malformed source key '{Key}', skipping.",
                        phraseId, sourceKey);
                    continue;
                }

                phrases.Add(new MutashabihatPhrase
                {
                    Id                   = phraseId,
                    SurahCount           = phraseEl.GetProperty("surahs").GetInt32(),
                    AyahCount            = phraseEl.GetProperty("ayahs").GetInt32(),
                    TotalOccurrenceCount = phraseEl.GetProperty("count").GetInt32(),
                    SourceSurahNumber    = srcSurah,
                    SourceAyahNumber     = srcAyah,
                    SourceFromWordIndex  = sourceEl.GetProperty("from").GetInt32(),
                    SourceToWordIndex    = sourceEl.GetProperty("to").GetInt32(),
                });

                // Occurrence map: { "2:23": [[15,17],[25,27]], ... }
                if (!phraseEl.TryGetProperty("ayah", out var ayahMap))
                    continue;

                foreach (var ayahProp in ayahMap.EnumerateObject())
                {
                    if (!TryParseAyahKey(ayahProp.Name, out var oSurah, out var oAyah))
                    {
                        _logger.LogWarning(
                            "Mutashabihat: phrase {PhraseId} has malformed ayah key '{Key}', skipping.",
                            phraseId, ayahProp.Name);
                        continue;
                    }

                    foreach (var rangeEl in ayahProp.Value.EnumerateArray())
                    {
                        var range = rangeEl.EnumerateArray().ToArray();
                        if (range.Length != 2)
                        {
                            _logger.LogWarning(
                                "Mutashabihat: phrase {PhraseId} ayah '{AyahKey}' has malformed range, skipping.",
                                phraseId, ayahProp.Name);
                            continue;
                        }

                        occurrences.Add(new MutashabihatPhraseOccurrence
                        {
                            PhraseId      = phraseId,
                            SurahNumber   = oSurah,
                            AyahNumber    = oAyah,
                            FromWordIndex = range[0].GetInt32(),
                            ToWordIndex   = range[1].GetInt32(),
                        });
                    }
                }
            }

            // ── 2. Parse phrase_verses.json ────────────────────────────────────────
            var versesJson = await File.ReadAllTextAsync(versesPath, cancellationToken);
            var versesRaw = JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(versesJson)
                ?? throw new InvalidOperationException("phrase_verses.json deserialised to null.");

            var phraseIdSet  = phrases.Select(p => p.Id).ToHashSet();
            var ayahLinks    = new List<AyahMutashabihatPhrase>();
            var mismatchCount = 0;

            foreach (var (ayahKey, phraseIdsEl) in versesRaw)
            {
                if (!TryParseAyahKey(ayahKey, out var surah, out var ayah))
                {
                    _logger.LogWarning(
                        "Mutashabihat: phrase_verses.json has malformed key '{Key}', skipping.", ayahKey);
                    continue;
                }

                foreach (var pidEl in phraseIdsEl.EnumerateArray())
                {
                    var pid = pidEl.GetInt32();
                    if (!phraseIdSet.Contains(pid))
                    {
                        mismatchCount++;
                        _logger.LogWarning(
                            "Mutashabihat: phrase_verses.json references PhraseId {PhraseId} " +
                            "not present in phrases.json (ayah '{AyahKey}'). Link skipped.",
                            pid, ayahKey);
                        continue;
                    }

                    ayahLinks.Add(new AyahMutashabihatPhrase
                    {
                        SurahNumber = surah,
                        AyahNumber  = ayah,
                        PhraseId    = pid,
                    });
                }
            }

            // ── 3. Bulk insert using batches ───────────────────────────────────────
            const int BatchSize = 500;

            var uniqueOccurrences = occurrences
                .GroupBy(o => new { o.PhraseId, o.SurahNumber, o.AyahNumber, o.FromWordIndex, o.ToWordIndex })
                .Select(g => g.First())
                .ToList();

            var uniqueAyahLinks = ayahLinks
                .GroupBy(l => new { l.SurahNumber, l.AyahNumber, l.PhraseId })
                .Select(g => g.First())
                .ToList();

            _logger.LogInformation(
                "Mutashabihat: inserting {P} phrases, {O} occurrences (deduplicated from {RawO}), {L} ayah-phrase links (deduplicated from {RawL}) " +
                "(cross-file mismatches: {M}).",
                phrases.Count, uniqueOccurrences.Count, occurrences.Count, uniqueAyahLinks.Count, ayahLinks.Count, mismatchCount);

            using var transaction = await _db.Database.BeginTransactionAsync(cancellationToken);
            try
            {
                await BulkInsertAsync(phrases,           BatchSize, cancellationToken);
                await BulkInsertAsync(uniqueOccurrences, BatchSize, cancellationToken);
                await BulkInsertAsync(uniqueAyahLinks,   BatchSize, cancellationToken);

                await transaction.CommitAsync(cancellationToken);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Mutashabihat: seeding failed, rolling back transaction.");
                await transaction.RollbackAsync(cancellationToken);
                throw;
            }

            _logger.LogInformation("Mutashabihat: seed completed successfully.");
        }

        // ── Helpers ─────────────────────────────────────────────────────────────────

        /// <summary>
        /// Parses an ayah key in the format "surahNumber:ayahNumber".
        /// Returns false when the key is null, empty, or malformed.
        /// </summary>
        internal static bool TryParseAyahKey(string? key, out int surah, out int ayah)
        {
            surah = 0;
            ayah  = 0;
            if (string.IsNullOrWhiteSpace(key)) return false;

            var idx = key.IndexOf(':');
            if (idx < 1 || idx >= key.Length - 1) return false;

            return int.TryParse(key[..idx], out surah)
                && int.TryParse(key[(idx + 1)..], out ayah);
        }

        /// <summary>Inserts items in fixed-size batches and saves after each batch.</summary>
        private async Task BulkInsertAsync<T>(
            List<T> items,
            int batchSize,
            CancellationToken cancellationToken) where T : class
        {
            for (var i = 0; i < items.Count; i += batchSize)
            {
                var batch = items.GetRange(i, Math.Min(batchSize, items.Count - i));
                _db.Set<T>().AddRange(batch);
                await _db.SaveChangesAsync(cancellationToken);
                _db.ChangeTracker.Clear();   // free memory between batches
            }
        }

        private async Task SeedQuranPagesAsync(CancellationToken cancellationToken)
        {
            var sourceDir = _options.SourceDirectory;
            var pagesPath = Path.Combine(sourceDir, "page_bounds.json");

            if (!File.Exists(pagesPath))
            {
                var msg = $"Mutashabihat seed failed: page_bounds.json not found in '{sourceDir}'.";
                _logger.LogError("{Message}", msg);
                throw new InvalidOperationException(msg);
            }

            _logger.LogInformation("Mutashabihat: seeding Quran pages table...");

            var pagesJson = await File.ReadAllTextAsync(pagesPath, cancellationToken);
            var pagesRaw = JsonSerializer.Deserialize<List<QuranPageSeedingDto>>(pagesJson, new JsonSerializerOptions
            {
                PropertyNameCaseInsensitive = true
            }) ?? throw new InvalidOperationException("page_bounds.json deserialised to null.");

            var entities = pagesRaw.Select(p => new QuranPage
            {
                PageNumber = p.Page_Number,
                StartSurah = p.Start_Surah,
                StartAyah  = p.Start_Ayah,
                EndSurah   = p.End_Surah,
                EndAyah    = p.End_Ayah
            }).ToList();

            await BulkInsertAsync(entities, 100, cancellationToken);
            _logger.LogInformation("Mutashabihat: seeded {Count} Quran pages.", entities.Count);
        }

        private class QuranPageSeedingDto
        {
            public int Page_Number { get; set; }
            public int Start_Surah { get; set; }
            public int Start_Ayah { get; set; }
            public int End_Surah { get; set; }
            public int End_Ayah { get; set; }
        }
    }
}
