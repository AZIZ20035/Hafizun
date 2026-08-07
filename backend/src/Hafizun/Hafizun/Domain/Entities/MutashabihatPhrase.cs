namespace Hafizun.Domain.Entities
{
    /// <summary>
    /// Represents a repeated/similar Quranic phrase from the mutashabihat dataset.
    /// <see cref="Id"/> is the PhraseId from the source JSON (not DB-generated).
    /// </summary>
    public class MutashabihatPhrase
    {
        /// <summary>
        /// PhraseId from the phrases.json root key. Not auto-generated.
        /// </summary>
        public int Id { get; set; }

        /// <summary>Number of distinct surahs that contain this phrase.</summary>
        public int SurahCount { get; set; }

        /// <summary>Number of distinct ayahs that contain this phrase.</summary>
        public int AyahCount { get; set; }

        /// <summary>Total number of occurrences of this phrase across the Quran.</summary>
        public int TotalOccurrenceCount { get; set; }

        /// <summary>Surah number of the reference/source ayah.</summary>
        public int SourceSurahNumber { get; set; }

        /// <summary>Ayah number of the reference/source ayah.</summary>
        public int SourceAyahNumber { get; set; }

        /// <summary>Starting word index (inclusive) of the phrase in the source ayah.</summary>
        public int SourceFromWordIndex { get; set; }

        /// <summary>Ending word index (inclusive) of the phrase in the source ayah.</summary>
        public int SourceToWordIndex { get; set; }

        /// <summary>Navigation: all occurrences of this phrase throughout the Quran.</summary>
        public ICollection<MutashabihatPhraseOccurrence> Occurrences { get; set; } = new List<MutashabihatPhraseOccurrence>();

        /// <summary>Navigation: optimised reverse-lookup links from ayah to this phrase.</summary>
        public ICollection<AyahMutashabihatPhrase> AyahLinks { get; set; } = new List<AyahMutashabihatPhrase>();
    }
}
