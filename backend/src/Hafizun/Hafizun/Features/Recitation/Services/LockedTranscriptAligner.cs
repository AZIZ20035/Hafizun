using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;
using Hafizun.Features.Recitation.Models;

namespace Hafizun.Features.Recitation.Services
{
	/// <summary>
	/// Cumulative locked-transcript ↔ mushaf aligner (K=2 exact word-skip + confirmed wide skip + ≤2 ayah skip/re-say).
	/// Replaces the one-token look-ahead/behind FSM for sparse ASR word_stable streams.
	/// </summary>
	public static class LockedTranscriptAligner
	{
		/// <summary>Max recitable mushaf words to skip (Missing) when spoken exact-matches further ahead.</summary>
		public const int MaxExactSkipRecitable = 2;

		/// <summary>Max recitable mushaf words to skip when spoken exact-matches and is confirmed by the next spoken word.</summary>
		public const int MaxWideSkipRecitable = 10;

		/// <summary>Max full ayahs to skip (Missing) when spoken exact-matches a later ayah-start.</summary>
		public const int MaxAyahSkip = 2;

		/// <summary>Max prior ayahs to treat as re-say (Extra) when spoken exact-matches a prior ayah-start.</summary>
		public const int MaxAyahLookBehind = 2;

		/// <summary>Max spoken tokens to peek ahead when detecting ASR-inserted extra words.</summary>
		public const int MaxInsertionLookAhead = 3;

		/// <summary>Max spoken tokens to scan ahead when checking skipped words are still present.</summary>
		public const int MaxOccupancyLookAhead = 12;

		/// <summary>
		/// Short particles (من/في/ما) often recur later in the ayah — they must not block a real skip.
		/// </summary>
		public const int MinOccupancyStemLength = 3;

		public const string RepeatedAyahNote = "Repeated earlier ayah.";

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
				var undershoot = IsSpokenLetterUndershoot(expectedNorm, spokenNorm);
				var alPrefixSoft = IsAlPrefixSoftPair(expectedNorm, spokenNorm);
				var exactAhead = FindExactMatchWithinSkip(expectedWords, ei, spoken, spokenNorm);

				// Exact hit within K only when current does not match and skip is safe.
				if (exactAhead is int hit && hit > ei
				    && !match.IsMatch && !overshoot && !undershoot && !alPrefixSoft
				    && CanEmitSkip(
					    expectedWords, ei, hit, spokenTokens, si, spoken, spokenNorm, expectedImlaei))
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

				if (match.IsMatch || overshoot || undershoot || alPrefixSoft)
				{
					evaluations.Add(MakeEval(
						expected.GlobalIndex,
						expected.Text ?? "",
						spoken,
						WordStatus.Correct,
						BuildNotes(expectedImlaei, spoken, softMatch: !match.IsMatch || match.IsSoft || overshoot || undershoot || alPrefixSoft)));
					ei++;
					si++;
					continue;
				}

				// Confirmed wide skip: > K words, but confirmed by the *next* spoken word matching
				// (or unique exact hit when this is the last spoken token).
				if (TryFindConfirmedWideSkipAhead(expectedWords, ei, spokenTokens, si, spoken, spokenNorm) is int wideHit
				    && CanEmitSkip(
					    expectedWords, ei, wideHit, spokenTokens, si, spoken, spokenNorm, expectedImlaei))
				{
					EmitMissingRange(evaluations, expectedWords, ei, wideHit);
					var hitWord = expectedWords[wideHit];
					var hitImlaei = ImlaeiOf(hitWord);
					evaluations.Add(MakeEval(
						hitWord.GlobalIndex,
						hitWord.Text ?? "",
						spoken,
						WordStatus.Correct,
						BuildNotes(hitImlaei, spoken, softMatch: false)));
					ei = wideHit + 1;
					si++;
					continue;
				}

				// Exact ayah-start within ≤2 ayahs ahead → Missing skipped ayah words + Correct.
				if (TryFindConfirmedAyahStartAhead(
					    expectedWords, ei, spokenTokens, si, spoken, spokenNorm) is int ayahHit
				    && CanEmitSkip(
					    expectedWords, ei, ayahHit, spokenTokens, si, spoken, spokenNorm, expectedImlaei))
				{
					EmitMissingRange(evaluations, expectedWords, ei, ayahHit);
					var hitWord = expectedWords[ayahHit];
					var hitImlaei = ImlaeiOf(hitWord);
					evaluations.Add(MakeEval(
						hitWord.GlobalIndex,
						hitWord.Text ?? "",
						spoken,
						WordStatus.Correct,
						BuildNotes(hitImlaei, spoken, softMatch: false)));
					ei = ayahHit + 1;
					si++;
					continue;
				}

				// Prior ayah-start re-say → Extra; keep mushaf cursor.
				if (TryConsumeAyahResay(
					    expectedWords, ei, spokenTokens, si, spoken, spokenNorm) is { } resay)
				{
					evaluations.Add(MakeEval(
						expected.GlobalIndex,
						expected.Text ?? "",
						resay.SpokenText,
						WordStatus.Extra,
						[
							new EvaluationNote
							{
								Type = EvaluationNoteType.Pronunciation,
								Message = RepeatedAyahNote
							}
						]));
					si = resay.NextSpokenIndex;
					continue;
				}

				// Inserted-word recovery: if a nearby following spoken token matches the
				// current expected word, the current spoken is ASR noise (filler / fragment).
				// Mark skipped spoken tokens as Extra without shifting the mushaf cursor.
				if (!ArabicNormalizer.IsSimilarWord(expectedImlaei, spoken))
				{
					var insertionHit = false;
					var peekLimit = Math.Min(spokenTokens.Count, si + 1 + MaxInsertionLookAhead);
					for (var peek = si + 1; peek < peekLimit; peek++)
					{
						var peekToken = spokenTokens[peek]?.Trim() ?? "";
						if (peekToken.Length == 0)
							continue;

						var peekNorm = ArabicNormalizer.Normalize(peekToken);
						var peekMatch = ArabicNormalizer.MatchLettersPrecomputed(
							expectedImlaei, expectedNorm, peekToken, peekNorm);
						var peekOvershoot = IsSpokenLetterOvershoot(expectedNorm, peekNorm);
						var peekUndershoot = IsSpokenLetterUndershoot(expectedNorm, peekNorm);
						var peekAlPrefix = IsAlPrefixSoftPair(expectedNorm, peekNorm);

						if (peekMatch.IsMatch || peekOvershoot || peekUndershoot || peekAlPrefix)
						{
							for (var x = si; x < peek; x++)
							{
								var t = spokenTokens[x]?.Trim() ?? "";
								if (t.Length == 0)
									continue;
								evaluations.Add(MakeEval(
									expected.GlobalIndex,
									expected.Text ?? "",
									t,
									WordStatus.Extra,
									[
										new EvaluationNote
										{
											Type = EvaluationNoteType.Pronunciation,
											Message = "Extra word."
										}
									]));
							}

							si = peek;
							insertionHit = true;
							break;
						}
					}

					if (insertionHit)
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

			var ordered = CollapseEvaluations(evaluations);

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

			if (full.NewCursor < cursorIn)
				EnsureRewindResayDelta(expectedWords, full.Evaluations, delta);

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

		/// <summary>
		/// Prefer last non-Extra status per wordIndex so mid-take re-say Extra does not wipe Correct.
		/// Beyond-mushaf Extra still wins on the last word index (legacy Last() behavior).
		/// </summary>
		private static List<WordEvaluation> CollapseEvaluations(List<WordEvaluation> evaluations)
		{
			return evaluations
				.GroupBy(e => e.WordIndex)
				.Select(g =>
				{
					var list = g.ToList();
					var beyond = list.LastOrDefault(e =>
						e.Status == WordStatus.Extra
						&& e.Notes.Any(n => n.Message == "Extra word beyond expected text."));
					if (beyond is not null)
						return beyond;

					var lastNonExtra = list.LastOrDefault(e => e.Status != WordStatus.Extra);
					return lastNonExtra ?? list.Last();
				})
				.OrderBy(e => e.WordIndex)
				.ToList();
		}

		private static void EnsureRewindResayDelta(
			IReadOnlyList<SessionWord> expectedWords,
			List<WordEvaluation> fullEvals,
			List<WordEvaluation> delta)
		{
			var first = fullEvals.FirstOrDefault(e => e.Status == WordStatus.Correct);
			if (first is null)
				return;

			var idx = expectedWords.ToList().FindIndex(w => w.GlobalIndex == first.WordIndex);
			if (idx < 0 || !IsAyahStart(expectedWords, idx))
				return;

			if (!first.Notes.Any(n => n.Message == RepeatedAyahNote))
			{
				first.Notes.Add(new EvaluationNote
				{
					Type = EvaluationNoteType.Pronunciation,
					Message = RepeatedAyahNote
				});
				first.Message = WordEvaluationMessageFactory.For(first.Status, first.Notes);
			}

			if (delta.All(e => e.WordIndex != first.WordIndex))
				delta.Insert(0, first);
			else
			{
				var existing = delta.First(e => e.WordIndex == first.WordIndex);
				if (!existing.Notes.Any(n => n.Message == RepeatedAyahNote))
				{
					existing.Notes.Add(new EvaluationNote
					{
						Type = EvaluationNoteType.Pronunciation,
						Message = RepeatedAyahNote
					});
					existing.Message = WordEvaluationMessageFactory.For(existing.Status, existing.Notes);
				}
			}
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

		/// <summary>
		/// Skip → Missing only when safe: not a near-miss on current, skipped words absent
		/// from the remaining spoken line, and hit is confirmed (next token or unique).
		/// </summary>
		private static bool CanEmitSkip(
			IReadOnlyList<SessionWord> expectedWords,
			int fromEi,
			int hit,
			IReadOnlyList<string> spokenTokens,
			int spokenIndex,
			string spoken,
			string spokenNorm,
			string currentExpectedImlaei)
		{
			if (hit <= fromEi)
				return false;

			// Near-miss on the current mushaf word → do not jump (prefer Wrong).
			if (IsNearMissCurrentWord(currentExpectedImlaei, spoken))
				return false;

			// If any skipped expected word still appears later in the locked spoken line, it is not Missing.
			if (SkippedWordsStillPresentInSpoken(expectedWords, fromEi, hit, spokenTokens, spokenIndex))
				return false;

			return IsSkipConfirmed(expectedWords, fromEi, hit, spokenTokens, spokenIndex, spoken, spokenNorm);
		}

		/// <summary>
		/// True when spoken is a near-miss for the current expected word (do not K=2/wide/ayah-skip).
		/// Uses default Levenshtein similarity plus a collapsed shared-prefix check so geminated
		/// siblings like الرحمن/الرحيم hold, without treating unrelated ال* pairs (الحمد/الرحمن) as similar.
		/// </summary>
		private static bool IsNearMissCurrentWord(string expectedImlaei, string spoken)
		{
			if (ArabicNormalizer.IsSimilarWord(expectedImlaei, spoken))
				return true;

			var a = CollapseLetterDoubles(ArabicNormalizer.Normalize(expectedImlaei));
			var b = CollapseLetterDoubles(ArabicNormalizer.Normalize(spoken));
			if (a.Length < 4 || b.Length < 4 || string.Equals(a, b, StringComparison.Ordinal))
				return false;

			var common = 0;
			var limit = Math.Min(a.Length, b.Length);
			while (common < limit && a[common] == b[common])
				common++;

			return common >= 4;
		}

		/// <summary>Collapse runs of identical letters (shadda gemination) for near-miss prefix checks.</summary>
		private static string CollapseLetterDoubles(string s)
		{
			if (s.Length < 2)
				return s;

			var builder = new System.Text.StringBuilder(s.Length);
			builder.Append(s[0]);
			for (var i = 1; i < s.Length; i++)
			{
				if (s[i] == s[i - 1])
					continue;
				builder.Append(s[i]);
			}

			return builder.ToString();
		}

		/// <summary>
		/// True when any expected word in <c>[fromEi, hit)</c> soft/exact-matches a spoken token
		/// after the current one (still in the locked caption).
		/// Short recurring particles are ignored so they cannot block a true wide skip.
		/// </summary>
		private static bool SkippedWordsStillPresentInSpoken(
			IReadOnlyList<SessionWord> expectedWords,
			int fromEi,
			int hit,
			IReadOnlyList<string> spokenTokens,
			int spokenIndex)
		{
			var peekEnd = Math.Min(spokenTokens.Count, spokenIndex + 1 + MaxOccupancyLookAhead);
			for (var j = fromEi; j < hit; j++)
			{
				if (IsMarkerOnly(expectedWords[j]) || string.IsNullOrWhiteSpace(expectedWords[j].Text))
					continue;

				var imlaei = ImlaeiOf(expectedWords[j]);
				var expectedNorm = ExpectedNorm(expectedWords[j]);
				if (expectedNorm.Length < MinOccupancyStemLength)
					continue;

				for (var k = spokenIndex + 1; k < peekEnd; k++)
				{
					var t = spokenTokens[k]?.Trim() ?? "";
					if (t.Length == 0)
						continue;

					var tNorm = ArabicNormalizer.Normalize(t);
					var m = ArabicNormalizer.MatchLettersPrecomputed(imlaei, expectedNorm, t, tNorm);
					if (m.IsMatch || IsExactRecitableMatch(expectedWords[j], t, tNorm))
						return true;
				}
			}

			return false;
		}

		/// <summary>
		/// Confirm skip: next spoken matches the word after hit, or (no next) hit is unique in the skip window.
		/// </summary>
		private static bool IsSkipConfirmed(
			IReadOnlyList<SessionWord> expectedWords,
			int fromEi,
			int hit,
			IReadOnlyList<string> spokenTokens,
			int spokenIndex,
			string spoken,
			string spokenNorm)
		{
			var nextSpoken = PeekNextSpoken(spokenTokens, spokenIndex + 1);
			if (nextSpoken is not null)
				return NextRecitableExactMatches(expectedWords, hit, nextSpoken);

			// Single locked token / end of line: allow only a unique hit in [fromEi .. hit].
			var pool = new List<int>();
			for (var i = fromEi; i <= hit && i < expectedWords.Count; i++)
			{
				if (IsMarkerOnly(expectedWords[i]) || string.IsNullOrWhiteSpace(expectedWords[i].Text))
					continue;
				pool.Add(i);
			}

			return IsUniqueExactAmong(expectedWords, pool, spoken, spokenNorm, hit);
		}

		private static int? TryFindConfirmedWideSkipAhead(
			IReadOnlyList<SessionWord> expectedWords,
			int fromEi,
			IReadOnlyList<string> spokenTokens,
			int spokenIndex,
			string spoken,
			string spokenNorm)
		{
			var nextSpoken = PeekNextSpoken(spokenTokens, spokenIndex + 1);
			var candidates = new List<int>();
			var skipped = 0;
			for (var i = fromEi + 1; i < expectedWords.Count; i++)
			{
				if (IsMarkerOnly(expectedWords[i]))
					continue;
				if (string.IsNullOrWhiteSpace(expectedWords[i].Text))
					continue;

				skipped++;
				if (skipped <= MaxExactSkipRecitable)
					continue; // Handled by FindExactMatchWithinSkip
				if (skipped > MaxWideSkipRecitable)
					break;

				if (IsExactRecitableMatch(expectedWords[i], spoken, spokenNorm))
					candidates.Add(i);
			}

			if (candidates.Count == 0)
				return null;

			if (nextSpoken is not null)
			{
				foreach (var start in candidates)
				{
					if (NextRecitableExactMatches(expectedWords, start, nextSpoken))
						return start;
				}

				return null;
			}

			// No confirmer yet (last locked word in the growing caption):
			// allow only a unique, distinctive stem (len≥5) so من/في/الله cannot jump.
			if (spokenNorm.Length < 5)
				return null;

			var uniquenessPool = new List<int> { fromEi };
			var poolSkipped = 0;
			for (var i = fromEi + 1; i < expectedWords.Count && poolSkipped < MaxWideSkipRecitable; i++)
			{
				if (IsMarkerOnly(expectedWords[i]) || string.IsNullOrWhiteSpace(expectedWords[i].Text))
					continue;
				uniquenessPool.Add(i);
				poolSkipped++;
			}

			foreach (var start in candidates)
			{
				if (IsUniqueExactAmong(expectedWords, uniquenessPool, spoken, spokenNorm, start))
					return start;
			}

			return null;
		}

		private static int? TryFindConfirmedAyahStartAhead(
			IReadOnlyList<SessionWord> expectedWords,
			int fromEi,
			IReadOnlyList<string> spokenTokens,
			int spokenIndex,
			string spoken,
			string spokenNorm)
		{
			var starts = FindAyahStartsAhead(expectedWords, fromEi, MaxAyahSkip);
			if (starts.Count == 0)
				return null;

			var candidates = new List<int>();
			foreach (var start in starts)
			{
				if (IsExactRecitableMatch(expectedWords[start], spoken, spokenNorm))
					candidates.Add(start);
			}

			if (candidates.Count == 0)
				return null;

			var nextSpoken = PeekNextSpoken(spokenTokens, spokenIndex + 1);
			if (nextSpoken is not null)
			{
				foreach (var start in candidates)
				{
					if (NextRecitableExactMatches(expectedWords, start, nextSpoken))
						return start;
				}

				return null;
			}

			// Single spoken token: accept only when the stem is unique among current + candidate starts.
			var uniquenessPool = new List<int> { fromEi };
			uniquenessPool.AddRange(starts);
			foreach (var start in candidates)
			{
				if (IsUniqueExactAmong(expectedWords, uniquenessPool, spoken, spokenNorm, start))
					return start;
			}

			return null;
		}

		private static (int NextSpokenIndex, string SpokenText)? TryConsumeAyahResay(
			IReadOnlyList<SessionWord> expectedWords,
			int fromEi,
			IReadOnlyList<string> spokenTokens,
			int spokenIndex,
			string spoken,
			string spokenNorm)
		{
			var starts = FindAyahStartsBehind(expectedWords, fromEi, MaxAyahLookBehind);
			if (starts.Count == 0)
				return null;

			var candidates = new List<int>();
			foreach (var start in starts)
			{
				if (start >= fromEi)
					continue;
				if (IsExactRecitableMatch(expectedWords[start], spoken, spokenNorm))
					candidates.Add(start);
			}

			if (candidates.Count == 0)
				return null;

			var nextSpoken = PeekNextSpoken(spokenTokens, spokenIndex + 1);
			int? accepted = null;
			var confirmedWithSecond = false;
			if (nextSpoken is not null)
			{
				foreach (var start in candidates)
				{
					if (NextRecitableExactMatches(expectedWords, start, nextSpoken))
					{
						accepted = start;
						confirmedWithSecond = true;
						break;
					}
				}
			}
			else
			{
				var uniquenessPool = new List<int> { fromEi };
				uniquenessPool.AddRange(starts);
				foreach (var start in candidates)
				{
					if (IsUniqueExactAmong(expectedWords, uniquenessPool, spoken, spokenNorm, start))
					{
						accepted = start;
						break;
					}
				}
			}

			if (accepted is null)
				return null;

			var ayahStart = accepted.Value;
			var surah = expectedWords[ayahStart].SurahNumber;
			var ayah = expectedWords[ayahStart].AyahNumber;
			var taken = new List<string> { spoken };
			var si = spokenIndex + 1;
			var mushafPos = ayahStart + 1;

			// If 2-token confirm matched, consume the confirmer as part of the re-say span.
			if (confirmedWithSecond)
			{
				while (si < spokenTokens.Count)
				{
					var t = spokenTokens[si]?.Trim() ?? "";
					si++;
					if (t.Length == 0)
						continue;
					taken.Add(t);
					break;
				}

				if (FindNextRecitableIndex(expectedWords, ayahStart + 1) is int confirmerIdx)
					mushafPos = confirmerIdx + 1;
			}

			// Continue consuming exact remainder of that prior ayah as Extra.
			while (si < spokenTokens.Count)
			{
				var t = spokenTokens[si]?.Trim() ?? "";
				if (t.Length == 0)
				{
					si++;
					continue;
				}

				var nextMushaf = FindNextRecitableIndex(expectedWords, mushafPos);
				if (nextMushaf is null)
					break;

				var w = expectedWords[nextMushaf.Value];
				if (w.SurahNumber != surah || w.AyahNumber != ayah)
					break;

				var tNorm = ArabicNormalizer.Normalize(t);
				if (!IsExactRecitableMatch(w, t, tNorm))
					break;

				taken.Add(t);
				si++;
				mushafPos = nextMushaf.Value + 1;
			}

			return (si, string.Join(" ", taken));
		}

		private static bool IsUniqueExactAmong(
			IReadOnlyList<SessionWord> expectedWords,
			IReadOnlyList<int> poolIndices,
			string spoken,
			string spokenNorm,
			int targetIndex)
		{
			var hits = 0;
			foreach (var i in poolIndices.Distinct())
			{
				if (i < 0 || i >= expectedWords.Count)
					continue;
				if (!IsExactRecitableMatch(expectedWords[i], spoken, spokenNorm))
					continue;
				hits++;
				if (hits > 1)
					return false;
			}

			return hits == 1 && IsExactRecitableMatch(expectedWords[targetIndex], spoken, spokenNorm);
		}

		private static bool NextRecitableExactMatches(
			IReadOnlyList<SessionWord> expectedWords,
			int ayahStartIndex,
			string nextSpoken)
		{
			var nextIdx = FindNextRecitableIndex(expectedWords, ayahStartIndex + 1);
			if (nextIdx is null)
				return false;

			var nextNorm = ArabicNormalizer.Normalize(nextSpoken);
			return IsExactRecitableMatch(expectedWords[nextIdx.Value], nextSpoken, nextNorm);
		}

		private static string? PeekNextSpoken(IReadOnlyList<string> spokenTokens, int fromIndex)
		{
			for (var i = fromIndex; i < spokenTokens.Count; i++)
			{
				var t = spokenTokens[i]?.Trim() ?? "";
				if (t.Length > 0)
					return t;
			}

			return null;
		}

		private static int? FindNextRecitableIndex(IReadOnlyList<SessionWord> expectedWords, int fromInclusive)
		{
			for (var i = fromInclusive; i < expectedWords.Count; i++)
			{
				if (IsMarkerOnly(expectedWords[i]))
					continue;
				if (string.IsNullOrWhiteSpace(expectedWords[i].Text))
					continue;
				return i;
			}

			return null;
		}

		/// <summary>True when index is the first recitable word of its (surah, ayah).</summary>
		internal static bool IsAyahStart(IReadOnlyList<SessionWord> expectedWords, int index)
		{
			if (index < 0 || index >= expectedWords.Count)
				return false;

			var word = expectedWords[index];
			if (IsMarkerOnly(word) || string.IsNullOrWhiteSpace(word.Text))
				return false;

			for (var i = index - 1; i >= 0; i--)
			{
				var prev = expectedWords[i];
				if (IsMarkerOnly(prev) || string.IsNullOrWhiteSpace(prev.Text))
					continue;

				return prev.SurahNumber != word.SurahNumber || prev.AyahNumber != word.AyahNumber;
			}

			return true;
		}

		internal static List<int> FindAyahStartsAhead(
			IReadOnlyList<SessionWord> expectedWords,
			int fromEi,
			int maxAyahs)
		{
			var result = new List<int>();
			if (maxAyahs <= 0 || fromEi < 0 || fromEi >= expectedWords.Count)
				return result;

			var current = expectedWords[fromEi];
			var lastSurah = current.SurahNumber;
			var lastAyah = current.AyahNumber;

			for (var i = fromEi + 1; i < expectedWords.Count && result.Count < maxAyahs; i++)
			{
				if (!IsAyahStart(expectedWords, i))
					continue;

				var w = expectedWords[i];
				if (w.SurahNumber == lastSurah && w.AyahNumber == lastAyah)
					continue;

				result.Add(i);
				lastSurah = w.SurahNumber;
				lastAyah = w.AyahNumber;
			}

			return result;
		}

		internal static List<int> FindAyahStartsBehind(
			IReadOnlyList<SessionWord> expectedWords,
			int fromEi,
			int maxAyahs)
		{
			var result = new List<int>();
			if (maxAyahs <= 0 || fromEi <= 0)
				return result;

			for (var i = fromEi - 1; i >= 0 && result.Count < maxAyahs; i--)
			{
				if (!IsAyahStart(expectedWords, i))
					continue;
				result.Add(i);
			}

			result.Reverse();
			return result;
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

		/// <summary>
		/// ASR truncation: spoken is a proper prefix of expected with 1–2 letters missing
		/// (وَهُوَ ↔ وَهُ). Blocks ultra-short stems like الذي↔ال (missing=2, spoken len=2).
		/// </summary>
		private static bool IsSpokenLetterUndershoot(string expectedNorm, string spokenNorm)
		{
			if (spokenNorm.Length < 2 || expectedNorm.Length <= spokenNorm.Length)
				return false;
			if (!expectedNorm.StartsWith(spokenNorm, StringComparison.Ordinal))
				return false;

			var missing = expectedNorm.Length - spokenNorm.Length;
			if (missing is < 1 or > 2)
				return false;

			// missing=2 requires a longer spoken stem so ال≠الذي, في≠فيها-like false hits stay hard.
			return missing == 1 || spokenNorm.Length >= 3;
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
