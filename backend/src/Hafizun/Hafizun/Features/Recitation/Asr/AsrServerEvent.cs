namespace Hafizun.Features.Recitation.Asr
{
	public sealed class AsrWordToken
	{
		public string Text { get; init; } = string.Empty;
		public string State { get; init; } = string.Empty; // "stable" | "partial"
	}

	public sealed class AsrServerEvent
	{
		public required string Type { get; init; }
		public string? Text { get; init; }
		public string? Message { get; init; }
		public string? RawJson { get; init; }

		/// <summary>Locked prefix from partial / final (monotonic during an utterance).</summary>
		public string? Stable { get; init; }

		/// <summary>Alias used on some final payloads.</summary>
		public string? StableText { get; init; }

		public string? Hypothesis { get; init; }
		public string? NewText { get; init; }
		public string? Reason { get; init; }
		public bool? Incremental { get; init; }
		public bool? UtteranceComplete { get; init; }

		/// <summary>0-based word index within the current utterance.</summary>
		public int? WordIndex { get; init; }

		/// <summary>VAD sub-event: speech_start, speech_end, hangover, speech_resume, scroll.</summary>
		public string? VadEvent { get; init; }

		public bool? Held { get; init; }
		public bool? Streaming { get; init; }
		public bool? Repeat { get; init; }

		/// <summary>True when this word_stable was part of a phrase-chunk burst.</summary>
		public bool? Chunk { get; init; }

		/// <summary>Count of newly locked words in a <c>stable</c> phrase_chunk event.</summary>
		public int? ChunkWords { get; init; }

		public double? LatencyMs { get; init; }
		public double? AsrMs { get; init; }

		public bool? QuranAligned { get; init; }
		public double? MatchScore { get; init; }
		public double? Coverage { get; init; }
		public int? Surah { get; init; }
		public int? Ayah { get; init; }
		public string? SurahName { get; init; }
		public string? CanonicalAyah { get; init; }

		public IReadOnlyList<AsrWordToken> Words { get; init; } = [];

		/// <summary>
		/// Take finished — user Stop (or explicit utterance_complete).
		/// Silence / force_cut are NOT completed takes under the live-captions contract.
		/// Do not re-score the full line; words were already compared via word_stable.
		/// </summary>
		public bool IsUtteranceCompleteFinal =>
			string.Equals(Type, "final", StringComparison.OrdinalIgnoreCase)
			&& (UtteranceComplete == true
			    || string.Equals(Reason, "manual_stop", StringComparison.OrdinalIgnoreCase));

		/// <summary>
		/// Mid-stream word lock — score from <c>stable_text</c>. Not a finished take.
		/// Requires <c>reason=word_stable</c>; <c>incremental</c> missing counts as true
		/// (only explicit <c>false</c> rejects). Never true for utterance-complete / manual_stop.
		/// </summary>
		public bool IsWordFinal =>
			string.Equals(Type, "final", StringComparison.OrdinalIgnoreCase)
			&& !IsUtteranceCompleteFinal
			&& string.Equals(Reason, "word_stable", StringComparison.OrdinalIgnoreCase)
			&& Incremental != false;

		public string EffectiveStableText =>
			!string.IsNullOrWhiteSpace(StableText) ? StableText! :
			!string.IsNullOrWhiteSpace(Stable) ? Stable! :
			Text ?? string.Empty;
	}
}
