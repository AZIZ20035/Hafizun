namespace Hafizun.Features.Recitation.Models
{
	/// <summary>
	/// Canonical comparison-engine input: one ASR-locked word (never provisional).
	/// Built only from <c>final</c> + <c>reason=word_stable</c>.
	/// </summary>
	public sealed class LockedSpokenWord
	{
		/// <summary>0-based index in the growing locked line for this utterance.</summary>
		public int WordIndex { get; init; }

		/// <summary>The newly locked Arabic words (usually 1, but multiple in phrase chunks).</summary>
		public IReadOnlyList<string> Words { get; init; } = [];

		/// <summary>Full locked line AFTER this word was appended (source of truth).</summary>
		public string StableText { get; init; } = string.Empty;

		/// <summary>True when several word_stable events arrived as one phrase burst.</summary>
		public bool FromPhraseChunk { get; init; }

		/// <summary>Wall-clock optional; telemetry only.</summary>
		public double? LatencyMs { get; init; }
	}
}
