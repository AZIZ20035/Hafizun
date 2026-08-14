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
			while (spokenIndex < spokenWords.Count)
			{
				var raw = spokenWords[spokenIndex];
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
				var subWords = ExtractRecitableSubWords(expectedImlaei);

				// ── Multi-token Imlaei compound word matching (e.g., "يَا يَحْيَىٰ" -> ["يَا", "يَحْيَىٰ"]) ──
				if (subWords.Count > 1)
				{
					// Option 1: Multi-word spoken window in current spokenWords batch
					var multiSpokenTokens = new List<string> { spoken };
					var peekIdx = spokenIndex;
					while (peekIdx < spokenWords.Count && multiSpokenTokens.Count < subWords.Count)
					{
						var peekRaw = spokenWords[peekIdx];
						if (!string.IsNullOrWhiteSpace(peekRaw))
						{
							multiSpokenTokens.Add(peekRaw.Trim());
						}
						peekIdx++;
					}

					if (multiSpokenTokens.Count == subWords.Count)
					{
						var allSubWordsMatch = true;
						for (int i = 0; i < subWords.Count; i++)
						{
							if (!ArabicNormalizer.LettersMatch(subWords[i], multiSpokenTokens[i]))
							{
								allSubWordsMatch = false;
								break;
							}
						}

						if (allSubWordsMatch || ArabicNormalizer.LettersMatch(expectedImlaei, string.Join(" ", multiSpokenTokens)))
						{
							var combinedSpoken = string.Join(" ", multiSpokenTokens);
							evaluations.Add(MakeEval(
								expected.GlobalIndex,
								expectedText,
								combinedSpoken,
								WordStatus.Correct,
								BuildNotes(expectedImlaei, combinedSpoken, false)));

							expected.PartialSpokenText = null;
							current++;
							spokenIndex = peekIdx;
							continue;
						}
					}

					// Option 2: Single spoken token matching subWords[0] (streaming first sub-token arrival)
					if (ArabicNormalizer.LettersMatch(subWords[0], spoken))
					{
						expected.PartialSpokenText = spoken;
						evaluations.Add(MakeEval(
							expected.GlobalIndex,
							expectedText,
							spoken,
							WordStatus.Correct,
							BuildNotes(subWords[0], spoken, false)));

						// Keep current at current (hold cursor for next sub-token to arrive)
						continue;
					}

					// Option 3: Subsequent sub-token arrival matching subWords[i] (i > 0) when PartialSpokenText was set
					if (!string.IsNullOrWhiteSpace(expected.PartialSpokenText))
					{
						var subIdx = subWords.FindIndex(sw => ArabicNormalizer.LettersMatch(sw, spoken));
						if (subIdx > 0)
						{
							var combinedSpoken = expected.PartialSpokenText + " " + spoken;
							expected.PartialSpokenText = combinedSpoken;

							var existingEval = evaluations.FirstOrDefault(e => e.WordIndex == expected.GlobalIndex);
							if (existingEval != null)
							{
								evaluations.Remove(existingEval);
							}

							evaluations.Add(MakeEval(
								expected.GlobalIndex,
								expectedText,
								combinedSpoken,
								WordStatus.Correct,
								BuildNotes(expectedImlaei, combinedSpoken, false)));

							if (subIdx == subWords.Count - 1)
							{
								expected.PartialSpokenText = null;
								current++; // All sub-tokens completed! Advance cursor.
							}
							continue;
						}
					}

					// Omitting sub-tokens -> clear partial state
					expected.PartialSpokenText = null;
				}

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

				var isExactMatch = ArabicNormalizer.LettersMatchExactPrecomputed(imlaeiText, expectedNorm, spoken, spokenNorm);
				if (!isExactMatch)
				{
					var subWords = ExtractRecitableSubWords(imlaeiText);
					if (subWords.Count > 0 && ArabicNormalizer.LettersMatchExact(subWords[0], spoken))
					{
						isExactMatch = true;
					}
				}

				if (isExactMatch)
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
