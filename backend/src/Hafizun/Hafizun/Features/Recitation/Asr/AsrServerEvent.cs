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
		public IReadOnlyList<AsrWordToken> Words { get; init; } = [];

		/// <summary>
		/// Mid-ayah word lock (not a finished verse).
		/// </summary>
		public bool IsWordFinal =>
			string.Equals(Type, "final", StringComparison.OrdinalIgnoreCase)
			&& (Incremental == true
			    || string.Equals(Reason, "word_stable", StringComparison.OrdinalIgnoreCase)
			    || UtteranceComplete == false);

		/// <summary>
		/// Finished segment / ayah — safe to treat as completed utterance.
		/// </summary>
		public bool IsUtteranceCompleteFinal =>
			string.Equals(Type, "final", StringComparison.OrdinalIgnoreCase)
			&& !IsWordFinal;

		public string EffectiveStableText =>
			!string.IsNullOrWhiteSpace(StableText) ? StableText! :
			!string.IsNullOrWhiteSpace(Stable) ? Stable! :
			Text ?? string.Empty;
	}
}
