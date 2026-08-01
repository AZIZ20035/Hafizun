using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;
using Microsoft.Extensions.Logging;

namespace Hafizun.Features.Recitation.Services
{
	public interface IWordComparisonEngine
	{
		/// <summary>Score one ASR-locked word (Python word_stable). Primary API.</summary>
		WordComparisonResult CompareNextWord(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			string spokenWord);

		/// <summary>Score a batch sequentially (tests / rare multi-token fallback).</summary>
		WordComparisonResult Compare(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			IReadOnlyList<string> spokenWords);
	}

	public sealed class WordComparisonResult
	{
		public List<WordEvaluation> Evaluations { get; init; } = [];
		public int NewCursor { get; init; }
	}

	/// <summary>
	/// Word-by-word mushaf comparison for Python word_stable events.
	/// One spoken word → advance mushaf cursor → emit evaluations in order.
	/// </summary>
	public sealed class WordComparisonEngine : IWordComparisonEngine
	{
		private const int LookAheadWindow = 8;
		/// <summary>Max jump for short / common words (norm length ≤ 4).</summary>
		private const int CommonWordLookAheadMax = 2;
		private const int CommonWordNormLength = 4;
		/// <summary>Far jumps allowed only for distinctive exact matches (unique in window).</summary>
		private const int DistinctiveMinNormLength = 5;

		private readonly ILogger<WordComparisonEngine> logger;

		public WordComparisonEngine(ILogger<WordComparisonEngine> logger)
		{
			this.logger = logger;
		}

		public WordComparisonResult CompareNextWord(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			string spokenWord)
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

			return ScoreWords(expectedWords, cursor, [spokenWord.Trim()]);
		}

		public WordComparisonResult Compare(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			IReadOnlyList<string> spokenWords)
		{
			ArgumentNullException.ThrowIfNull(expectedWords);
			ArgumentNullException.ThrowIfNull(spokenWords);
			return ScoreWords(expectedWords, cursor, spokenWords);
		}

		private WordComparisonResult ScoreWords(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			IReadOnlyList<string> spokenWords)
		{
			if (cursor < 0)
				cursor = 0;

			var evaluations = new List<WordEvaluation>();
			var current = SkipMarkers(expectedWords, cursor, evaluations);

			logger.LogInformation(
				"[Compare] START cursor={Cursor} spoken=[{Spoken}]",
				current,
				string.Join(" | ", spokenWords));

			foreach (var raw in spokenWords)
			{
				if (string.IsNullOrWhiteSpace(raw))
					continue;

				current = SkipMarkers(expectedWords, current, evaluations);
				if (current >= expectedWords.Count)
				{
					logger.LogWarning("[Compare] Past end of expected words; ignoring '{Spoken}'", raw);
					break;
				}

				var spoken = raw.Trim();

				// Blank mushaf slots: data error — mark Wrong and keep the same spoken token
				// for the next real expected word (do not consume ASR on empty rows).
				while (current < expectedWords.Count &&
				       string.IsNullOrWhiteSpace(expectedWords[current].Text))
				{
					var blank = expectedWords[current];
					logger.LogWarning(
						"[Compare] Empty expected word at index={WordIndex}; marking Wrong",
						blank.GlobalIndex);
					evaluations.Add(MakeEval(
						blank.GlobalIndex,
						blank.Text ?? "",
						"",
						WordStatus.Wrong,
						[
							new EvaluationNote
							{
								Type = EvaluationNoteType.Pronunciation,
								Message = "Empty expected mushaf word."
							}
						]));
					current++;
				}

				current = SkipMarkers(expectedWords, current, evaluations);
				if (current >= expectedWords.Count)
				{
					logger.LogWarning("[Compare] Past end after empty/marker skip; ignoring '{Spoken}'", spoken);
					break;
				}

				var expected = expectedWords[current];
				var expectedText = expected.Text ?? string.Empty;
				var match = ArabicNormalizer.MatchLetters(expectedText, spoken);

				logger.LogInformation(
					"[Compare] wordIndex={WordIndex} expected='{Expected}' spoken='{Spoken}' normE='{NE}' normS='{NS}' match={Match} soft={Soft}",
					expected.GlobalIndex,
					expectedText,
					spoken,
					ArabicNormalizer.Normalize(expectedText),
					ArabicNormalizer.Normalize(spoken),
					match.IsMatch,
					match.IsSoft);

				if (match.IsMatch)
				{
					evaluations.Add(MakeEval(
						expected.GlobalIndex,
						expectedText,
						spoken,
						WordStatus.Correct,
						BuildNotes(expectedText, spoken, match.IsSoft)));
					current++;
					continue;
				}

				var lookAhead = FindLookAhead(expectedWords, current, spoken);
				if (lookAhead is int target)
				{
					logger.LogWarning(
						"[Compare] REALIGN to wordIndex={Target} from cursor={Cursor}",
						expectedWords[target].GlobalIndex,
						current);

					for (var i = current; i < target; i++)
					{
						var w = expectedWords[i];
						if (ArabicNormalizer.IsNonRecitableMarker(w.Text))
						{
							evaluations.Add(MakeEval(w.GlobalIndex, w.Text ?? "", "", WordStatus.Correct, []));
							continue;
						}

						if (string.IsNullOrWhiteSpace(w.Text))
						{
							evaluations.Add(MakeEval(w.GlobalIndex, w.Text ?? "", "", WordStatus.Wrong, [
								new EvaluationNote
								{
									Type = EvaluationNoteType.Pronunciation,
									Message = "Empty expected mushaf word."
								}
							]));
							continue;
						}

						evaluations.Add(MakeEval(
							w.GlobalIndex,
							w.Text ?? "",
							"",
							WordStatus.Missing,
							[
								new EvaluationNote
								{
									Type = EvaluationNoteType.Pronunciation,
									Message = "Skipped or missed word."
								}
							]));
					}

					var hit = expectedWords[target];
					var hitMatch = ArabicNormalizer.MatchLetters(hit.Text, spoken);
					evaluations.Add(MakeEval(
						hit.GlobalIndex,
						hit.Text ?? "",
						spoken,
						WordStatus.Correct,
						BuildNotes(hit.Text ?? "", spoken, hitMatch.IsSoft)));
					current = target + 1;
					continue;
				}

				evaluations.Add(MakeEval(
					expected.GlobalIndex,
					expectedText,
					spoken,
					WordStatus.Wrong,
					[
						new EvaluationNote
						{
							Type = EvaluationNoteType.Pronunciation,
							Message = "Different word."
						}
					]));
				current++;
			}

			current = SkipMarkers(expectedWords, current, evaluations);

			var ordered = evaluations
				.GroupBy(e => e.WordIndex)
				.Select(g => g.Last())
				.OrderBy(e => e.WordIndex)
				.ToList();

			logger.LogInformation(
				"[Compare] END newCursor={Cursor} statuses=[{Statuses}]",
				current,
				string.Join(", ", ordered.Select(e => $"{e.WordIndex}:{e.Status}")));

			return new WordComparisonResult { Evaluations = ordered, NewCursor = current };
		}

		private int SkipMarkers(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			List<WordEvaluation> evaluations)
		{
			while (cursor < expectedWords.Count &&
			       ArabicNormalizer.IsNonRecitableMarker(expectedWords[cursor].Text))
			{
				var m = expectedWords[cursor];
				evaluations.Add(MakeEval(m.GlobalIndex, m.Text ?? "", "", WordStatus.Correct, []));
				cursor++;
			}

			return cursor;
		}

		/// <summary>
		/// Conservative realign: exact letter match only, short/common words ≤ 2 slots,
		/// longer words only if unique exact hit in the window.
		/// </summary>
		private static int? FindLookAhead(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			string spoken)
		{
			var spokenNorm = ArabicNormalizer.Normalize(spoken);
			if (spokenNorm.Length == 0)
				return null;

			var end = Math.Min(expectedWords.Count, cursor + 1 + LookAheadWindow);
			var matches = new List<int>();
			for (var i = cursor + 1; i < end; i++)
			{
				var text = expectedWords[i].Text;
				if (ArabicNormalizer.IsNonRecitableMarker(text) || string.IsNullOrWhiteSpace(text))
					continue;
				// Exact only — soft ال/clitic must not trigger realign.
				if (ArabicNormalizer.LettersMatchExact(text, spoken))
					matches.Add(i);
			}

			if (matches.Count == 0)
				return null;

			var nearest = matches[0];
			var distance = nearest - cursor;

			// Ambiguous duplicates in window → never guess.
			if (matches.Count > 1)
				return null;

			// Short / high-frequency forms: only near jumps.
			if (spokenNorm.Length <= CommonWordNormLength && distance > CommonWordLookAheadMax)
				return null;

			// Longer forms: allow further jump only when distinctive enough.
			if (spokenNorm.Length < DistinctiveMinNormLength && distance > CommonWordLookAheadMax)
				return null;

			return nearest;
		}

		private static WordEvaluation MakeEval(
			int wordIndex,
			string expected,
			string spoken,
			WordStatus status,
			List<EvaluationNote> notes) =>
			new()
			{
				WordIndex = wordIndex,
				ExpectedWord = expected,
				SpokenWord = spoken,
				Status = status,
				Notes = notes
			};

		private static List<EvaluationNote> BuildNotes(string expected, string spoken, bool softMatch)
		{
			var notes = new List<EvaluationNote>();
			if (softMatch)
			{
				notes.Add(new EvaluationNote
				{
					Type = EvaluationNoteType.Pronunciation,
					Message = "Minor form difference"
				});
			}

			if (string.Equals(expected, spoken, StringComparison.Ordinal))
				return notes;

			var eMarks = ArabicNormalizer.SignificantHarakatSignature(expected);
			var sMarks = ArabicNormalizer.SignificantHarakatSignature(spoken);

			// ASR often omits all diacritics — that is not a student tashkeel error.
			if (sMarks.Length == 0)
				return notes;

			if (string.Equals(eMarks, sMarks, StringComparison.Ordinal))
				return notes;

			if (eMarks.Length == 0 && sMarks.Length > 0)
			{
				notes.Add(new EvaluationNote
				{
					Type = EvaluationNoteType.Tashkeel,
					Message = "Extra tashkeel information"
				});
				return notes;
			}

			notes.Add(new EvaluationNote
			{
				Type = EvaluationNoteType.Tashkeel,
				Message = "Different harakah"
			});
			return notes;
		}
	}
}
