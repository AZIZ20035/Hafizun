using System.Text.Json.Serialization;
using Hafizun.Features.Recitation.Asr;

namespace Hafizun.Features.Recitation.Models
{
	public sealed class PartialTranscriptPayload
	{
		public string Text { get; init; } = string.Empty;
		public string Stable { get; init; } = string.Empty;
		public string Hypothesis { get; init; } = string.Empty;
		public IReadOnlyList<AsrWordToken> Words { get; init; } = [];
		public bool Held { get; init; }
		public bool Streaming { get; init; }
	}

	public sealed class StableTranscriptPayload
	{
		public string Text { get; init; } = string.Empty;
		public string NewText { get; init; } = string.Empty;
		public bool Incremental { get; init; }
		public string Reason { get; init; } = string.Empty;

		[JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
		public int? ChunkWords { get; init; }
	}

	public sealed class FinalTranscriptPayload
	{
		public string Text { get; init; } = string.Empty;
		public string StableText { get; init; } = string.Empty;
		public string Reason { get; init; } = string.Empty;
		public bool Incremental { get; init; }
		public bool UtteranceComplete { get; init; }
		public bool IsWordFinal { get; init; }

		[JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
		public int? WordIndex { get; init; }

		public bool Repeat { get; init; }

		[JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
		public bool? Chunk { get; init; }

		[JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
		public bool? QuranAligned { get; init; }

		[JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
		public double? MatchScore { get; init; }

		[JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
		public double? Coverage { get; init; }

		[JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
		public int? Surah { get; init; }

		[JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
		public int? Ayah { get; init; }

		[JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
		public string? SurahName { get; init; }

		[JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
		public string? CanonicalAyah { get; init; }
	}

	public sealed class VadEventPayload
	{
		public string Event { get; init; } = string.Empty;
	}
}
