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
			IReadOnlyDictionary<int, WordStatus>? priorStatuses = null);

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
	/// Mushaf comparison for Python word_stable events via cumulative locked-transcript alignment.
	/// </summary>
	public sealed class WordComparisonEngine : IWordComparisonEngine
	{
		public WordComparisonResult OnLockedWord(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			LockedSpokenWord spoken,
			IReadOnlyDictionary<int, WordStatus>? priorStatuses = null)
		{
			ArgumentNullException.ThrowIfNull(spoken);

			var line = !string.IsNullOrWhiteSpace(spoken.StableText)
				? spoken.StableText
				: string.Join(" ", spoken.Words ?? []);

			var tokens = LockedTranscriptAligner.Tokenize(line);
			return LockedTranscriptAligner.AlignCumulativeDelta(
				expectedWords,
				cursor,
				tokens,
				priorStatuses);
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

			return LockedTranscriptAligner.Align(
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
			return LockedTranscriptAligner.Align(expectedWords, cursor, spokenWords);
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

		/// <summary>
		/// True when SpokenWords for the cursor word is an in-progress compound partial
		/// (fewer tokens than Imla'i sub-words). Used by streaming sync.
		/// </summary>
		public static bool IsIncompleteCompoundPartial(SessionWord word, string? spoken)
		{
			if (string.IsNullOrWhiteSpace(spoken))
				return false;

			var imlaei = !string.IsNullOrWhiteSpace(word.ImlaeiText) ? word.ImlaeiText : word.Text;
			var subs = ExtractRecitableSubWords(imlaei);
			if (subs.Count <= 1)
				return false;

			return CountSpokenSubTokens(spoken) < subs.Count;
		}

		private static int CountSpokenSubTokens(string spoken) =>
			spoken.Split([' ', '\u00A0', '\t', '\r', '\n'], StringSplitOptions.RemoveEmptyEntries).Length;
	}
}
