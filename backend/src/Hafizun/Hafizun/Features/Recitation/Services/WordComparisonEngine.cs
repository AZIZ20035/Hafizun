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
	/// Word-by-word mushaf comparison for Python word_stable events.
	/// Cursor policy: prefer Wrong over multi-word Missing; recover one-word skips,
	/// self-correct, and ayah re-say without false jumps on common tokens.
	/// </summary>
	public sealed class WordComparisonEngine : IWordComparisonEngine
	{
		/// <summary>
		/// Exact look-ahead: only the next *recitable* mushaf word (markers skipped).
		/// Soft look-ahead disabled — it caused false Missing.
		/// Multi-word jumps disabled — ASR drift caused false Missing spans.
		/// </summary>
		private const int ExactLookAheadRecitable = 1;

		/// <summary>Look-behind window for ayah re-say.</summary>
		private const int LookBehindMax = 24;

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
					spokenIndex--;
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
					spokenIndex--;
					break;
				}

				var expected = expectedWords[current];
				var expectedText = expected.Text ?? string.Empty;
				var expectedImlaei = !string.IsNullOrWhiteSpace(expected.ImlaeiText) ? expected.ImlaeiText : expectedText;
				var subWords = ExtractRecitableSubWords(expectedImlaei);

				// Multi-token Imlaei compound (e.g. "يَا يَحْيَىٰ").
				if (subWords.Count > 1)
				{
					var multiSpokenTokens = new List<string> { spoken };
					var peekIdx = spokenIndex;
					while (peekIdx < spokenWords.Count && multiSpokenTokens.Count < subWords.Count)
					{
						var peekRaw = spokenWords[peekIdx];
						if (!string.IsNullOrWhiteSpace(peekRaw))
							multiSpokenTokens.Add(peekRaw.Trim());
						peekIdx++;
					}

					if (multiSpokenTokens.Count == subWords.Count)
					{
						var allSubWordsMatch = true;
						for (var i = 0; i < subWords.Count; i++)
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

							ClearPartial(expected);
							current++;
							spokenIndex = peekIdx;
							continue;
						}
					}

					// First sub-token only — hold cursor for the rest.
					if (ArabicNormalizer.LettersMatch(subWords[0], spoken)
					    && string.IsNullOrWhiteSpace(expected.PartialSpokenText))
					{
						expected.PartialSpokenText = spoken;
						evaluations.Add(MakeEval(
							expected.GlobalIndex,
							expectedText,
							spoken,
							WordStatus.Correct,
							BuildNotes(subWords[0], spoken, false)));
						continue;
					}

					// Later sub-token while partial is held.
					if (!string.IsNullOrWhiteSpace(expected.PartialSpokenText))
					{
						var already = CountSpokenSubTokens(expected.PartialSpokenText);
						var expectedNext = already < subWords.Count ? subWords[already] : null;

						if (expectedNext is not null && ArabicNormalizer.LettersMatch(expectedNext, spoken))
						{
							var combinedSpoken = expected.PartialSpokenText + " " + spoken;
							expected.PartialSpokenText = combinedSpoken;

							evaluations.Add(MakeEval(
								expected.GlobalIndex,
								expectedText,
								combinedSpoken,
								WordStatus.Correct,
								BuildNotes(expectedImlaei, combinedSpoken, false)));

							if (already + 1 >= subWords.Count)
							{
								ClearPartial(expected);
								current++;
							}

							continue;
						}

						// Partial abandoned — fall through to normal match / Wrong.
						ClearPartial(expected);
					}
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
					ClearPartial(expected);
					current++;
					continue;
				}

				var lookAhead = FindLookAhead(expectedWords, current, spoken, spokenNorm);
				if (lookAhead is LookAheadHit hit)
				{
					ClearPartial(expected);
					EmitSkippedRange(evaluations, expectedWords, current, hit.Index);
					var hitWord = expectedWords[hit.Index];
					var hitImlaei = !string.IsNullOrWhiteSpace(hitWord.ImlaeiText) ? hitWord.ImlaeiText : (hitWord.Text ?? "");
					evaluations.Add(MakeEval(
						hitWord.GlobalIndex,
						hitWord.Text ?? "",
						spoken,
						WordStatus.Correct,
						BuildNotes(hitImlaei, spoken, hit.Match.IsSoft)));
					ClearPartial(hitWord);
					current = hit.Index + 1;
					continue;
				}

				// Self-correct / ayah re-say.
				var lookBehind = FindLookBehind(expectedWords, current, spoken, spokenNorm);
				if (lookBehind is LookAheadHit behind)
				{
					ClearPartial(expected);
					var behindWord = expectedWords[behind.Index];
					var behindImlaei = !string.IsNullOrWhiteSpace(behindWord.ImlaeiText)
						? behindWord.ImlaeiText
						: (behindWord.Text ?? "");
					var behindNotes = new List<EvaluationNote>
					{
						new()
						{
							Type = EvaluationNoteType.Pronunciation,
							Message = behind.Index == PreviousRecitableIndex(expectedWords, current)
								? "Corrected previous word."
								: "Repeated earlier word."
						}
					};
					behindNotes.AddRange(BuildNotes(behindImlaei, spoken, behind.Match.IsSoft));
					evaluations.Add(MakeEval(
						behindWord.GlobalIndex,
						behindWord.Text ?? "",
						spoken,
						WordStatus.Correct,
						behindNotes));
					ClearPartial(behindWord);
					current = behind.Index + 1;
					current = SkipMarkers(expectedWords, current, evaluations);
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
				ClearPartial(expected);
				current++;
			}

			// Past end: allow re-say of an earlier word instead of only Extra.
			while (spokenIndex < spokenWords.Count && current >= expectedWords.Count)
			{
				var raw = spokenWords[spokenIndex];
				spokenIndex++;
				if (string.IsNullOrWhiteSpace(raw))
					continue;

				var spoken = raw.Trim();
				var spokenNorm = ArabicNormalizer.Normalize(spoken);
				var lookBehind = FindLookBehind(expectedWords, expectedWords.Count, spoken, spokenNorm);
				if (lookBehind is LookAheadHit behind)
				{
					var behindWord = expectedWords[behind.Index];
					var behindImlaei = !string.IsNullOrWhiteSpace(behindWord.ImlaeiText)
						? behindWord.ImlaeiText
						: (behindWord.Text ?? "");
					var behindNotes = new List<EvaluationNote>
					{
						new()
						{
							Type = EvaluationNoteType.Pronunciation,
							Message = "Repeated earlier word."
						}
					};
					behindNotes.AddRange(BuildNotes(behindImlaei, spoken, behind.Match.IsSoft));
					evaluations.Add(MakeEval(
						behindWord.GlobalIndex,
						behindWord.Text ?? "",
						spoken,
						WordStatus.Correct,
						behindNotes));
					ClearPartial(behindWord);
					current = behind.Index + 1;
					current = SkipMarkers(expectedWords, current, evaluations);
					continue;
				}

				EmitExtraForRemaining(evaluations, spokenWords, spokenIndex - 1, expectedWords);
				break;
			}

			current = SkipMarkers(expectedWords, current, evaluations);

			// Last evaluation per word wins (partial Correct must not beat a later Wrong).
			var ordered = evaluations
				.GroupBy(e => e.WordIndex)
				.Select(g => g.Last())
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

		private static string ExpectedNorm(SessionWord word) =>
			!string.IsNullOrEmpty(word.NormalizedText)
				? word.NormalizedText
				: ArabicNormalizer.Normalize(!string.IsNullOrWhiteSpace(word.ImlaeiText) ? word.ImlaeiText : word.Text);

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
		/// One-recitable-word skip: spoken must exactly match the next recitable mushaf word.
		/// Markers between current and that word are auto-Corrected, not counted as distance.
		/// </summary>
		private static LookAheadHit? FindLookAhead(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			string spoken,
			string spokenNorm)
		{
			if (spokenNorm.Length == 0)
				return null;

			var next = NextRecitableIndex(expectedWords, cursor + 1);
			if (next < 0)
				return null;

			// Only the immediate next recitable word (ExactLookAheadRecitable == 1).
			if (ExactLookAheadRecitable != 1)
				return null;

			if (!TryGetRecitable(expectedWords[next], out var imlaeiText, out var expectedNorm))
				return null;

			if (!IsExactWordMatch(imlaeiText, expectedNorm, spoken, spokenNorm))
				return null;

			return new LookAheadHit(next, LetterMatchResult.Exact);
		}

		/// <summary>
		/// Look-behind: immediate previous (soft/exact self-correct) or ayah-start exact (re-say).
		/// No free distinctive jump — that rewound the cursor on common mid-ayah tokens.
		/// </summary>
		private static LookAheadHit? FindLookBehind(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			string spoken,
			string spokenNorm)
		{
			if (spokenNorm.Length == 0 || cursor <= 0)
				return null;

			var start = Math.Max(0, cursor - LookBehindMax);

			// 1) Immediate previous recitable — self-correct after Wrong.
			var prev = PreviousRecitableIndex(expectedWords, cursor);
			if (prev >= 0 && prev >= start
			    && TryGetRecitable(expectedWords[prev], out var prevImlaei, out var prevNorm))
			{
				if (IsExactWordMatch(prevImlaei, prevNorm, spoken, spokenNorm))
					return new LookAheadHit(prev, LetterMatchResult.Exact);

				if (ArabicNormalizer.LettersMatchSoftPrecomputed(prevNorm, spokenNorm))
					return new LookAheadHit(prev, LetterMatchResult.Soft);
			}

			// 2) Nearest ayah-start exact match within the window (re-say ayah).
			LookAheadHit? ayahStartExact = null;
			for (var i = cursor - 1; i >= start; i--)
			{
				if (!IsAyahStart(expectedWords, i))
					continue;
				if (!TryGetRecitable(expectedWords[i], out var imlaeiText, out var expectedNorm))
					continue;
				if (!IsExactWordMatch(imlaeiText, expectedNorm, spoken, spokenNorm))
					continue;

				ayahStartExact = new LookAheadHit(i, LetterMatchResult.Exact);
				break; // nearest ayah-start first (walking backward)
			}

			return ayahStartExact;
		}

		private static void EmitSkippedRange(
			List<WordEvaluation> evaluations,
			IReadOnlyList<SessionWord> expectedWords,
			int fromInclusive,
			int toExclusive)
		{
			for (var i = fromInclusive; i < toExclusive; i++)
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
		}

		private static bool TryGetRecitable(
			SessionWord word,
			out string imlaeiText,
			out string expectedNorm)
		{
			var text = word.Text;
			imlaeiText = !string.IsNullOrWhiteSpace(word.ImlaeiText) ? word.ImlaeiText : (text ?? "");
			expectedNorm = ExpectedNorm(word);

			if (ArabicNormalizer.IsNonRecitableMarker(text)
			    || ArabicNormalizer.IsNonRecitableMarker(imlaeiText)
			    || string.IsNullOrWhiteSpace(text))
				return false;

			return true;
		}

		private static bool IsExactWordMatch(
			string imlaeiText,
			string expectedNorm,
			string spoken,
			string spokenNorm)
		{
			if (ArabicNormalizer.LettersMatchExactPrecomputed(imlaeiText, expectedNorm, spoken, spokenNorm))
				return true;

			var subWords = ExtractRecitableSubWords(imlaeiText);
			return subWords.Count > 0 && ArabicNormalizer.LettersMatchExact(subWords[0], spoken);
		}

		private static bool IsAyahStart(IReadOnlyList<SessionWord> expectedWords, int index)
		{
			if (index < 0 || index >= expectedWords.Count)
				return false;
			if (index == 0)
				return true;

			var cur = expectedWords[index];
			for (var i = index - 1; i >= 0; i--)
			{
				var prev = expectedWords[i];
				if (ArabicNormalizer.IsNonRecitableMarker(prev.Text)
				    || ArabicNormalizer.IsNonRecitableMarker(prev.ImlaeiText)
				    || string.IsNullOrWhiteSpace(prev.Text))
					continue;

				return prev.SurahNumber != cur.SurahNumber || prev.AyahNumber != cur.AyahNumber;
			}

			return true;
		}

		private static int PreviousRecitableIndex(IReadOnlyList<SessionWord> expectedWords, int cursor)
		{
			for (var i = cursor - 1; i >= 0; i--)
			{
				if (TryGetRecitable(expectedWords[i], out _, out _))
					return i;
			}

			return -1;
		}

		private static int NextRecitableIndex(IReadOnlyList<SessionWord> expectedWords, int fromInclusive)
		{
			for (var i = fromInclusive; i < expectedWords.Count; i++)
			{
				if (TryGetRecitable(expectedWords[i], out _, out _))
					return i;
			}

			return -1;
		}

		private static void ClearPartial(SessionWord word) => word.PartialSpokenText = null;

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
