namespace Hafizun.Domain.Entities
{
    /// <summary>
    /// Optimised reverse-lookup link table: ayah → all phrases it contains.
    /// Populated from phrase_verses.json for fast "which phrases are in this ayah?" queries.
    /// </summary>
    public class AyahMutashabihatPhrase
    {
        public int SurahNumber { get; set; }

        public int AyahNumber { get; set; }

        /// <summary>Foreign key to <see cref="MutashabihatPhrase"/>.</summary>
        public int PhraseId { get; set; }

        /// <summary>Navigation: the linked phrase.</summary>
        public MutashabihatPhrase Phrase { get; set; } = null!;
    }
}
