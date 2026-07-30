using Hafizun.Features.Recitation.Asr;

namespace Hafizun.Features.Recitation.Models
{
	public sealed class PartialTranscriptPayload
	{
		public string Text { get; init; } = string.Empty;
		public string Stable { get; init; } = string.Empty;
		public string Hypothesis { get; init; } = string.Empty;
		public IReadOnlyList<AsrWordToken> Words { get; init; } = [];
	}

	public sealed class StableTranscriptPayload
	{
		public string Text { get; init; } = string.Empty;
		public string NewText { get; init; } = string.Empty;
		public bool Incremental { get; init; }
		public string Reason { get; init; } = string.Empty;
	}

	public sealed class FinalTranscriptPayload
	{
		public string Text { get; init; } = string.Empty;
		public string StableText { get; init; } = string.Empty;
		public string Reason { get; init; } = string.Empty;
		public bool Incremental { get; init; }
		public bool UtteranceComplete { get; init; }
		public bool IsWordFinal { get; init; }
	}
}
