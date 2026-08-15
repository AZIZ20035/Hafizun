using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;
using Hafizun.Features.Recitation.Models;

namespace Hafizun.Features.Recitation.Services
{
	/// <summary>
	/// Cumulative locked-transcript ↔ mushaf aligner (K=2 exact expected-skip).
	/// Replaces the one-token look-ahead/behind FSM for sparse ASR word_stable streams.
	/// </summary>
	public static class LockedTranscriptAligner
	{
		/// <summary>Max recitable mushaf words to skip (Missing) when spoken exact-matches further ahead.</summary>
		public const int MaxExactSkipRecitable = 2;

		public static WordComparisonResult Align(
			IReadOnlyList<SessionWord> expectedWords,
			int startExpectedIndex,
			IReadOnlyList<string> spokenTokens)
		{
			ArgumentNullException.ThrowIfNull(expectedWords);
			ArgumentNullException.ThrowIfNull(spokenTokens);

			var evaluations = new List<WordEvaluation>();
			var ei = Math.Max(0, startExpectedIndex);
			var si = 0;

			ei = SkipMarkers(expectedWords, ei, evaluations);

			while (si < spokenTokens.Count && ei < expectedWords.Count)
			{
				ei = SkipMarkers(expectedWords, ei, evaluations);
				if (ei >= expectedWords.Count)
					break;

				var spoken = spokenTokens[si]?.Trim() ?? "";
				if (spoken.Length == 0)
				{
					si++;
					continue;
				}

				var expected = expectedWords[ei];
				if (string.IsNullOrWhiteSpace(expected.Text))
				{
					evaluations.Add(MakeEval(
						expected.GlobalIndex,
						expected.Text ?? "",
						"",
						WordStatus.Wrong,
						[
							new EvaluationNote
							{
								Type = EvaluationNoteType.Pronunciation,
								Message = "Empty expected mushaf word."
							}
						]));
					ei++;
					continue;
				}

				var expectedImlaei = ImlaeiOf(expected);
				var subWords = WordComparisonEngine.ExtractRecitableSubWords(expectedImlaei);

				// Multi-token Imlaei compound: consume matching spoken tokens.
				if (subWords.Count > 1)
				{
					var compound = TryAlignCompound(expected, expectedImlaei, subWords, spokenTokens, si);
					if (compound is { } c)
					{
						evaluations.Add(c.Eval);
						ei++;
						si = c.NextSpokenIndex;
						continue;
					}
				}

				var spokenNorm = ArabicNormalizer.Normalize(spoken);
				var expectedNorm = ExpectedNorm(expected);
				var match = ArabicNormalizer.MatchLettersPrecomputed(
					expectedImlaei, expectedNorm, spoken, spokenNorm);

				var overshoot = IsSpokenLetterOvershoot(expectedNorm, spokenNorm);
				var alPrefixSoft = IsAlPrefixSoftPair(expectedNorm, spokenNorm);
				var exactAhead = FindExactMatchWithinSkip(expectedWords, ei, spoken, spokenNorm);

				// Exact hit within K only when current does not match (incl. intentional ال-drop).
				if (exactAhead is int hit && hit > ei
				    && !match.IsMatch && !overshoot && !alPrefixSoft)
				{
					EmitMissingRange(evaluations, expectedWords, ei, hit);
					var hitWord = expectedWords[hit];
					var hitImlaei = ImlaeiOf(hitWord);
					evaluations.Add(MakeEval(
						hitWord.GlobalIndex,
						hitWord.Text ?? "",
						spoken,
						WordStatus.Correct,
						BuildNotes(hitImlaei, spoken, softMatch: false)));
					ei = hit + 1;
					si++;
					continue;
				}

				if (match.IsMatch || overshoot || alPrefixSoft)
				{
					evaluations.Add(MakeEval(
						expected.GlobalIndex,
						expected.Text ?? "",
						spoken,
						WordStatus.Correct,
						BuildNotes(expectedImlaei, spoken, softMatch: !match.IsMatch || match.IsSoft || overshoot || alPrefixSoft)));
					ei++;
					si++;
					continue;
				}

				// No match and no exact skip — Wrong and advance (consume spoken).
				evaluations.Add(MakeEval(
					expected.GlobalIndex,
					expected.Text ?? "",
					spoken,
					WordStatus.Wrong,
					[
						new EvaluationNote
						{
							Type = EvaluationNoteType.Pronunciation,
							Message = "Different word."
						}
					]));
				ei++;
				si++;
			}

			ei = SkipMarkers(expectedWords, ei, evaluations);

			// Extra spoken beyond mushaf.
			while (si < spokenTokens.Count)
			{
				var spoken = spokenTokens[si]?.Trim() ?? "";
				si++;
				if (spoken.Length == 0)
					continue;

				var lastGlobal = expectedWords.Count > 0 ? expectedWords[^1].GlobalIndex : -1;
				evaluations.Add(MakeEval(
					lastGlobal,
					"",
					spoken,
					WordStatus.Extra,
					[
						new EvaluationNote
						{
							Type = EvaluationNoteType.Pronunciation,
							Message = "Extra word beyond expected text."
						}
					]));
			}

			var ordered = evaluations
				.GroupBy(e => e.WordIndex)
				.Select(g => g.Last())
				.OrderBy(e => e.WordIndex)
				.ToList();

			WordEvaluationMessageFactory.ApplyMessages(ordered);
			return new WordComparisonResult { Evaluations = ordered, NewCursor = ei };
		}

		/// <summary>
		/// Re-align full locked line from mushaf start; return only delta evals vs <paramref name="cursor"/>.
		/// </summary>
		public static WordComparisonResult AlignCumulativeDelta(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			IReadOnlyList<string> fullSpokenLine,
			IReadOnlyDictionary<int, WordStatus>? priorStatuses)
		{
			var full = Align(expectedWords, startExpectedIndex: 0, fullSpokenLine);
			var cursorIn = Math.Max(0, cursor);

			var delta = full.Evaluations
				.Where(e =>
					e.WordIndex >= cursorIn
					|| (priorStatuses is not null
					    && priorStatuses.TryGetValue(e.WordIndex, out var prev)
					    && prev != e.Status))
				.OrderBy(e => e.WordIndex)
				.ToList();

			return new WordComparisonResult
			{
				Evaluations = delta,
				NewCursor = full.NewCursor
			};
		}

		public static IReadOnlyList<string> Tokenize(string? text)
		{
			if (string.IsNullOrWhiteSpace(text))
				return [];

			return text
				.Split([' ', '\u00A0', '\t', '\r', '\n'], StringSplitOptions.RemoveEmptyEntries)
				.Select(p => p.Trim())
				.Where(p => p.Length > 0)
				.ToList();
		}

		private static int? FindExactMatchWithinSkip(
			IReadOnlyList<SessionWord> expectedWords,
			int fromInclusive,
			string spoken,
			string spokenNorm)
		{
			if (spokenNorm.Length == 0)
				return null;

			var skipped = 0;
			for (var i = fromInclusive + 1; i < expectedWords.Count; i++)
			{
				if (IsMarkerOnly(expectedWords[i]))
					continue;

				if (string.IsNullOrWhiteSpace(expectedWords[i].Text))
					continue;

				if (skipped >= MaxExactSkipRecitable)
					break;

				skipped++;
				if (IsExactRecitableMatch(expectedWords[i], spoken, spokenNorm))
					return i;
			}

			return null;
		}

		private static bool IsExactRecitableMatch(SessionWord word, string spoken, string spokenNorm)
		{
			if (!TryGetRecitable(word, out var imlaei, out var expectedNorm))
				return false;

			if (ArabicNormalizer.LettersMatchExactPrecomputed(imlaei, expectedNorm, spoken, spokenNorm))
				return true;

			var subs = WordComparisonEngine.ExtractRecitableSubWords(imlaei);
			return subs.Count > 0 && ArabicNormalizer.LettersMatchExact(subs[0], spoken);
		}

		private static (WordEvaluation Eval, int NextSpokenIndex)? TryAlignCompound(
			SessionWord expected,
			string expectedImlaei,
			IReadOnlyList<string> subWords,
			IReadOnlyList<string> spokenTokens,
			int spokenIndex)
		{
			var taken = new List<string>();
			var idx = spokenIndex;
			while (idx < spokenTokens.Count && taken.Count < subWords.Count)
			{
				var t = spokenTokens[idx]?.Trim() ?? "";
				idx++;
				if (t.Length == 0)
					continue;
				taken.Add(t);
			}

			if (taken.Count != subWords.Count)
				return null;

			for (var i = 0; i < subWords.Count; i++)
			{
				if (!ArabicNormalizer.LettersMatch(subWords[i], taken[i]))
					return null;
			}

			var combined = string.Join(" ", taken);
			var eval = MakeEval(
				expected.GlobalIndex,
				expected.Text ?? "",
				combined,
				WordStatus.Correct,
				BuildNotes(expectedImlaei, combined, softMatch: false));
			return (eval, idx);
		}

		private static void EmitMissingRange(
			List<WordEvaluation> evaluations,
			IReadOnlyList<SessionWord> expectedWords,
			int fromInclusive,
			int toExclusive)
		{
			for (var i = fromInclusive; i < toExclusive; i++)
			{
				var w = expectedWords[i];
				if (IsMarkerOnly(w))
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

		private static int SkipMarkers(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			List<WordEvaluation> evaluations)
		{
			while (cursor < expectedWords.Count && IsMarkerOnly(expectedWords[cursor]))
			{
				var m = expectedWords[cursor];
				evaluations.Add(MakeEval(m.GlobalIndex, m.Text ?? "", "", WordStatus.Correct, []));
				cursor++;
			}

			return cursor;
		}

		private static bool IsMarkerOnly(SessionWord word) =>
			!string.IsNullOrWhiteSpace(word.Text)
			&& (ArabicNormalizer.IsNonRecitableMarker(word.Text)
			    || ArabicNormalizer.IsNonRecitableMarker(word.ImlaeiText));

		private static bool TryGetRecitable(SessionWord word, out string imlaeiText, out string expectedNorm)
		{
			imlaeiText = ImlaeiOf(word);
			expectedNorm = ExpectedNorm(word);
			if (string.IsNullOrWhiteSpace(word.Text))
				return false;
			if (IsMarkerOnly(word))
				return false;
			return true;
		}

		private static string ImlaeiOf(SessionWord word) =>
			!string.IsNullOrWhiteSpace(word.ImlaeiText) ? word.ImlaeiText : (word.Text ?? "");

		private static string ExpectedNorm(SessionWord word) =>
			!string.IsNullOrEmpty(word.NormalizedText)
				? word.NormalizedText
				: ArabicNormalizer.Normalize(ImlaeiOf(word));

		private static bool IsSpokenLetterOvershoot(string expectedNorm, string spokenNorm)
		{
			if (expectedNorm.Length < 3 || spokenNorm.Length <= expectedNorm.Length)
				return false;
			if (!spokenNorm.StartsWith(expectedNorm, StringComparison.Ordinal))
				return false;
			var extra = spokenNorm.Length - expectedNorm.Length;
			return extra is >= 1 and <= 2;
		}

		/// <summary>True when soft pair is only ال present/absent (الصراط ↔ صراط).</summary>
		private static bool IsAlPrefixSoftPair(string expectedNorm, string spokenNorm)
		{
			if (expectedNorm.Length > 2
			    && expectedNorm[0] == '\u0627' && expectedNorm[1] == '\u0644'
			    && string.Equals(expectedNorm[2..], spokenNorm, StringComparison.Ordinal))
				return true;

			if (spokenNorm.Length > 2
			    && spokenNorm[0] == '\u0627' && spokenNorm[1] == '\u0644'
			    && string.Equals(spokenNorm[2..], expectedNorm, StringComparison.Ordinal))
				return true;

			return false;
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
