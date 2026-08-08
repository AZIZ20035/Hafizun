namespace Hafizun.Domain.Entities
{
    /// <summary>
    /// Represents a single word-range occurrence of a mutashabihat phrase within a specific ayah.
    /// Multiple occurrences can exist for the same (PhraseId, SurahNumber, AyahNumber) tuple
    /// when the phrase repeats within the same ayah.
    /// </summary>
    public class MutashabihatPhraseOccurrence
    {
        /// <summary>Auto-generated identity key.</summary>
        public long Id { get; set; }

        /// <summary>Foreign key to <see cref="MutashabihatPhrase"/>.</summary>
        public int PhraseId { get; set; }

        public int SurahNumber { get; set; }

        public int AyahNumber { get; set; }

        /// <summary>Starting word index (inclusive) of the phrase in this ayah.</summary>
        public int FromWordIndex { get; set; }

        /// <summary>Ending word index (inclusive) of the phrase in this ayah.</summary>
        public int ToWordIndex { get; set; }

        /// <summary>Navigation: the parent phrase.</summary>
        public MutashabihatPhrase Phrase { get; set; } = null!;
    }
}
