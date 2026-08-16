using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;
using Hafizun.Features.Recitation.Models;

namespace Hafizun.Features.Recitation.Services
{
	public interface IWordComparisonEngine
	{
		/// <summary>
		/// Primary API: score from the full locked ASR line (<see cref="LockedSpokenWord.StableText"/>).
		/// </summary>
		WordComparisonResult OnLockedWord(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			LockedSpokenWord spoken,
			IReadOnlyDictionary<int, WordStatus>? priorStatuses = null,
			string? previousLockedLine = null);

		/// <summary>Score one ASR-locked word string (tests / thin wrappers).</summary>
		WordComparisonResult CompareNextWord(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			string spokenWord,
			IReadOnlyDictionary<int, WordStatus>? priorStatuses = null);

		/// <summary>Score a spoken token list starting at <paramref name="cursor"/> (tests).</summary>
		WordComparisonResult Compare(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			IReadOnlyList<string> spokenWords,
			IReadOnlyDictionary<int, WordStatus>? priorStatuses = null);
	}

	public sealed class WordComparisonResult
	{
		public List<WordEvaluation> Evaluations { get; init; } = [];
		public int NewCursor { get; init; }
	}

	/// <summary>
	/// Mushaf comparison for locked ASR transcripts via monotonic semi-global alignment.
	/// </summary>
	public sealed class WordComparisonEngine : IWordComparisonEngine
	{
		public WordComparisonResult OnLockedWord(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			LockedSpokenWord spoken,
			IReadOnlyDictionary<int, WordStatus>? priorStatuses = null,
			string? previousLockedLine = null)
		{
			ArgumentNullException.ThrowIfNull(spoken);

			var line = !string.IsNullOrWhiteSpace(spoken.StableText)
				? spoken.StableText
				: string.Join(" ", spoken.Words ?? []);

			var tokens = MonotonicTranscriptAligner.Tokenize(line);
			if (tokens.Count == 0)
			{
				return new WordComparisonResult
				{
					Evaluations = [],
					NewCursor = Math.Max(0, cursor)
				};
			}

			var prevTokens = MonotonicTranscriptAligner.Tokenize(previousLockedLine);
			if (IsMonotonicAppend(prevTokens, tokens))
			{
				var tail = tokens.Skip(prevTokens.Count).ToList();
				if (tail.Count == 0)
				{
					return new WordComparisonResult
					{
						Evaluations = [],
						NewCursor = Math.Max(0, cursor)
					};
				}

				return MonotonicTranscriptAligner.Align(expectedWords, cursor, tail);
			}

			// Tests / callers that omit previousLockedLine: score only the new words
			// when they are a proper tail of the cumulative line.
			var newWords = spoken.Words;
			if (cursor > 0
			    && prevTokens.Count == 0
			    && newWords is { Count: > 0 }
			    && newWords.Count < tokens.Count)
			{
				return MonotonicTranscriptAligner.Align(expectedWords, cursor, newWords);
			}

			return MonotonicTranscriptAligner.AlignCumulativeDelta(
				expectedWords,
				cursor,
				tokens,
				priorStatuses);
		}

		private static bool IsMonotonicAppend(
			IReadOnlyList<string> previous,
			IReadOnlyList<string> current)
		{
			if (previous.Count == 0 || current.Count < previous.Count)
				return false;

			for (var i = 0; i < previous.Count; i++)
			{
				if (!string.Equals(previous[i], current[i], StringComparison.Ordinal))
					return false;
			}

			return true;
		}

		public WordComparisonResult CompareNextWord(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			string spokenWord,
			IReadOnlyDictionary<int, WordStatus>? priorStatuses = null)
		{
			ArgumentNullException.ThrowIfNull(expectedWords);

			if (string.IsNullOrWhiteSpace(spokenWord))
			{
				return new WordComparisonResult
				{
					Evaluations = [],
					NewCursor = Math.Max(0, cursor)
				};
			}

			return MonotonicTranscriptAligner.Align(
				expectedWords,
				cursor,
				[spokenWord.Trim()]);
		}

		public WordComparisonResult Compare(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			IReadOnlyList<string> spokenWords,
			IReadOnlyDictionary<int, WordStatus>? priorStatuses = null)
		{
			ArgumentNullException.ThrowIfNull(expectedWords);
			ArgumentNullException.ThrowIfNull(spokenWords);
			return MonotonicTranscriptAligner.Align(expectedWords, cursor, spokenWords);
		}

		public static List<string> ExtractRecitableSubWords(string? text)
		{
			if (string.IsNullOrWhiteSpace(text))
				return [];

			var cleaned = System.Text.RegularExpressions.Regex.Replace(
				text,
				@"[\u06D6-\u06ED\u06DE\u06E9\u06DF\u06E0\u06E2\u06E3\u06E4\u06E5\u06E6\u06E7\u06E8\u06EA\u06EB\u06EC]",
				"").Trim();

			var parts = cleaned.Split([' ', '\u00A0', '\t', '\r', '\n'], StringSplitOptions.RemoveEmptyEntries);
			return parts.Where(p => !ArabicNormalizer.IsNonRecitableMarker(p)).ToList();
		}
	}
}
