using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;
using Hafizun.Features.Recitation.Models;

namespace Hafizun.Features.Recitation.Services
{
	public interface IWordComparisonEngine
	{
		/// <summary>
		/// Primary API: score one ASR-locked word (<see cref="LockedSpokenWord"/> from word_stable).
		/// </summary>
		WordComparisonResult OnLockedWord(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			LockedSpokenWord spoken);

		/// <summary>Score one ASR-locked word string (tests / thin wrappers).</summary>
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

	internal readonly record struct LookAheadHit(int Index, LetterMatchResult Match);

	/// <summary>
	/// Word-by-word mushaf comparison for Python word_stable events (v0.2.54: +1 lock/tick).
	/// Prefer sequential match; look-ahead only recovers a short intentional skip — never a long jump.
	/// </summary>
	public sealed class WordComparisonEngine : IWordComparisonEngine
	{
		/// <summary>v0.2.54 is true word-by-word — recover at most one skipped mushaf word.</summary>
		private const int LookAheadWindow = 1;

		public WordComparisonResult OnLockedWord(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			LockedSpokenWord spoken)
		{
			ArgumentNullException.ThrowIfNull(spoken);
			return Compare(expectedWords, cursor, spoken.Words);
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

			var spokenIndex = 0;
			foreach (var raw in spokenWords)
			{
				spokenIndex++;
				if (string.IsNullOrWhiteSpace(raw))
					continue;

				current = SkipMarkers(expectedWords, current, evaluations);
				if (current >= expectedWords.Count)
				{
					EmitExtraForRemaining(evaluations, spokenWords, spokenIndex - 1, expectedWords);
					break;
				}

				var spoken = raw.Trim();
				var spokenNorm = ArabicNormalizer.Normalize(spoken);

				while (current < expectedWords.Count &&
				       string.IsNullOrWhiteSpace(expectedWords[current].Text))
				{
					var blank = expectedWords[current];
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
					EmitExtraForRemaining(evaluations, spokenWords, spokenIndex - 1, expectedWords);
					break;
				}

				var expected = expectedWords[current];
				var expectedText = expected.Text ?? string.Empty;
				var expectedImlaei = !string.IsNullOrWhiteSpace(expected.ImlaeiText) ? expected.ImlaeiText : expectedText;
				var expectedNorm = ExpectedNorm(expected);
				var match = ArabicNormalizer.MatchLettersPrecomputed(
					expectedImlaei,
					expectedNorm,
					spoken,
					spokenNorm);

				if (match.IsMatch)
				{
					evaluations.Add(MakeEval(
						expected.GlobalIndex,
						expectedText,
						spoken,
						WordStatus.Correct,
						BuildNotes(expectedImlaei, spoken, match.IsSoft)));
					current++;
					continue;
				}

				var lookAhead = FindLookAhead(expectedWords, current, spoken, spokenNorm);
				if (lookAhead is LookAheadHit hit)
				{
					for (var i = current; i < hit.Index; i++)
					{
						var w = expectedWords[i];
						if (ArabicNormalizer.IsNonRecitableMarker(w.Text) || ArabicNormalizer.IsNonRecitableMarker(w.ImlaeiText))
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

					var hitWord = expectedWords[hit.Index];
					var hitImlaei = !string.IsNullOrWhiteSpace(hitWord.ImlaeiText) ? hitWord.ImlaeiText : (hitWord.Text ?? "");
					evaluations.Add(MakeEval(
						hitWord.GlobalIndex,
						hitWord.Text ?? "",
						spoken,
						WordStatus.Correct,
						BuildNotes(hitImlaei, spoken, hit.Match.IsSoft)));
					current = hit.Index + 1;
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
				.Select(g => g.OrderByDescending(e => StatusPriority(e.Status)).First())
				.OrderBy(e => e.WordIndex)
				.ToList();

			WordEvaluationMessageFactory.ApplyMessages(ordered);
			return new WordComparisonResult { Evaluations = ordered, NewCursor = current };
		}

		private static string ExpectedNorm(SessionWord word) =>
			!string.IsNullOrEmpty(word.NormalizedText)
				? word.NormalizedText
				: ArabicNormalizer.Normalize(!string.IsNullOrWhiteSpace(word.ImlaeiText) ? word.ImlaeiText : word.Text);

		private static int StatusPriority(WordStatus status) => status switch
		{
			WordStatus.Correct => 4,
			WordStatus.Missing => 3,
			WordStatus.Wrong => 2,
			WordStatus.Extra => 1,
			_ => 0
		};

		private void EmitExtraForRemaining(
			List<WordEvaluation> evaluations,
			IReadOnlyList<string> spokenWords,
			int startIndex,
			IReadOnlyList<SessionWord> expectedWords)
		{
			var lastGlobalIndex = expectedWords.Count > 0
				? expectedWords[^1].GlobalIndex
				: -1;

			for (var i = startIndex; i < spokenWords.Count; i++)
			{
				var word = spokenWords[i];
				if (string.IsNullOrWhiteSpace(word))
					continue;

				evaluations.Add(MakeEval(
					lastGlobalIndex,
					"",
					word.Trim(),
					WordStatus.Extra,
					[
						new EvaluationNote
						{
							Type = EvaluationNoteType.Pronunciation,
							Message = "Extra word beyond expected text."
						}
					]));
			}
		}

		private int SkipMarkers(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			List<WordEvaluation> evaluations)
		{
			while (cursor < expectedWords.Count &&
			       (ArabicNormalizer.IsNonRecitableMarker(expectedWords[cursor].Text) ||
			        ArabicNormalizer.IsNonRecitableMarker(expectedWords[cursor].ImlaeiText)))
			{
				var m = expectedWords[cursor];
				evaluations.Add(MakeEval(m.GlobalIndex, m.Text ?? "", "", WordStatus.Correct, []));
				cursor++;
			}

			return cursor;
		}

		/// <summary>
		/// Conservative look-ahead for v0.2.54 (+1 lock/tick).
		/// Only recovers skipping the immediate next mushaf word when the spoken lock
		/// matches it — never jumps farther (that caused false Missing).
		/// </summary>
		private static LookAheadHit? FindLookAhead(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			string spoken,
			string spokenNorm)
		{
			if (spokenNorm.Length == 0)
				return null;

			var end = Math.Min(expectedWords.Count, cursor + 1 + LookAheadWindow);
			LookAheadHit? exactAtNext = null;
			LookAheadHit? softAtNext = null;

			for (var i = cursor + 1; i < end; i++)
			{
				var word = expectedWords[i];
				var text = word.Text;
				var imlaeiText = !string.IsNullOrWhiteSpace(word.ImlaeiText) ? word.ImlaeiText : text;
				if (ArabicNormalizer.IsNonRecitableMarker(text) || ArabicNormalizer.IsNonRecitableMarker(imlaeiText) || string.IsNullOrWhiteSpace(text))
					continue;

				var expectedNorm = ExpectedNorm(word);

				if (ArabicNormalizer.LettersMatchExactPrecomputed(imlaeiText, expectedNorm, spoken, spokenNorm))
				{
					exactAtNext = new LookAheadHit(i, LetterMatchResult.Exact);
					break;
				}

				if (softAtNext is null
				    && ArabicNormalizer.LettersMatchSoftPrecomputed(expectedNorm, spokenNorm))
				{
					softAtNext = new LookAheadHit(i, LetterMatchResult.Soft);
				}
			}

			return exactAtNext ?? softAtNext;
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
				Notes = notes,
				Message = WordEvaluationMessageFactory.For(status, notes)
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
