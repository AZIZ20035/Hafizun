using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;
using Hafizun.Features.Recitation.Models;

namespace Hafizun.Features.Recitation.Services
{
	public interface IWordComparisonEngine
	{
		/// <summary>
		/// Primary API: score from the full locked ASR line (<see cref="LockedSpokenWord.StableText"/>).
		/// Live callers must pass <paramref name="takeStartCursor"/> (session field set on the first lock of the take).
		/// </summary>
		WordComparisonResult OnLockedWord(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			LockedSpokenWord spoken,
			IReadOnlyDictionary<int, WordStatus>? priorStatuses = null,
			string? previousLockedLine = null,
			int? takeStartCursor = null);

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
	/// Mushaf comparison for locked ASR transcripts via occupancy-constrained semi-global alignment.
	/// </summary>
	public sealed class WordComparisonEngine : IWordComparisonEngine
	{
		public WordComparisonResult OnLockedWord(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			LockedSpokenWord spoken,
			IReadOnlyDictionary<int, WordStatus>? priorStatuses = null,
			string? previousLockedLine = null,
			int? takeStartCursor = null)
		{
			ArgumentNullException.ThrowIfNull(spoken);

			var cursorIn = Math.Max(0, cursor);
			var line = !string.IsNullOrWhiteSpace(spoken.StableText)
				? spoken.StableText
				: string.Join(" ", spoken.Words ?? []);

			var tokens = TranscriptAligner.Tokenize(line);
			if (tokens.Count == 0)
				return Empty(cursorIn);

			var prevTokens = TranscriptAligner.Tokenize(previousLockedLine);
			if (SameTokens(prevTokens, tokens))
				return Empty(cursorIn);

			// First lock of this take: score the whole locked line from the live cursor.
			if (prevTokens.Count == 0)
				return HoldCursor(AlignWithMuqattaat(expectedWords, cursorIn, tokens), cursorIn);

			if (IsMonotonicAppend(prevTokens, tokens))
			{
				var tail = tokens.Skip(prevTokens.Count).ToList();
				if (tail.Count == 0)
					return Empty(cursorIn);

				return HoldCursor(AlignWithMuqattaat(expectedWords, cursorIn, tail), cursorIn);
			}

			// Gap-repair / prefix rewrite: realign this take from the persisted take
			// start. Do not rescore from mushaf 0 (that shifts later takes).
			var start = ResolveTakeStart(expectedWords, cursorIn, prevTokens, takeStartCursor);
			var full = AlignWithMuqattaat(expectedWords, start, tokens);
			return ToDelta(full, cursorIn, priorStatuses);
		}

		private static bool SameTokens(IReadOnlyList<string> a, IReadOnlyList<string> b)
		{
			if (a.Count == 0 || a.Count != b.Count)
				return false;

			for (var i = 0; i < a.Count; i++)
			{
				if (!string.Equals(a[i], b[i], StringComparison.Ordinal))
					return false;
			}

			return true;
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

		private static int ResolveTakeStart(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			IReadOnlyList<string> previousTokens,
			int? takeStartCursor)
		{
			if (takeStartCursor is int stored
			    && stored >= 0
			    && stored <= cursor)
				return stored;

			var start = cursor;
			var recitables = 0;
			while (start > 0 && recitables < previousTokens.Count)
			{
				start--;
				if (!IsMarkerWord(expectedWords[start]))
					recitables++;
			}

			return start;
		}

		private static bool IsMarkerWord(SessionWord word) =>
			!string.IsNullOrWhiteSpace(word.Text)
			&& (ArabicNormalizer.IsNonRecitableMarker(word.Text)
			    || ArabicNormalizer.IsNonRecitableMarker(word.ImlaeiText));

		private static WordComparisonResult ToDelta(
			WordComparisonResult full,
			int cursorIn,
			IReadOnlyDictionary<int, WordStatus>? priorStatuses)
		{
			var delta = full.Evaluations
				.Where(e =>
				{
					if (priorStatuses is not null
					    && priorStatuses.TryGetValue(e.WordIndex, out var prev)
					    && prev == e.Status)
						return false;

					return true;
				})
				.OrderBy(e => e.WordIndex)
				.ThenBy(e => e.Status == WordStatus.Extra ? 0 : 1)
				.ToList();

			return new WordComparisonResult
			{
				Evaluations = delta,
				NewCursor = Math.Max(cursorIn, full.NewCursor)
			};
		}

		private static WordComparisonResult HoldCursor(WordComparisonResult result, int cursorIn) =>
			new()
			{
				Evaluations = result.Evaluations,
				NewCursor = Math.Max(cursorIn, result.NewCursor)
			};

		private static WordComparisonResult Empty(int cursorIn) =>
			new()
			{
				Evaluations = [],
				NewCursor = cursorIn
			};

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

			return AlignWithMuqattaat(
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
			return AlignWithMuqattaat(expectedWords, cursor, spokenWords);
		}

		private static WordComparisonResult AlignWithMuqattaat(
			IReadOnlyList<SessionWord> expectedWords,
			int alignStartIndex,
			IReadOnlyList<string> spokenTokens)
		{
			var processed = MuqattaatSpokenPreprocessor.Preprocess(
				expectedWords,
				alignStartIndex,
				spokenTokens);
			return TranscriptAligner.Align(expectedWords, alignStartIndex, processed);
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
