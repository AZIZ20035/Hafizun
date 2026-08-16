using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;
using Hafizun.Features.Recitation.Models;

namespace Hafizun.Features.Recitation.Services
{
	/// <summary>
	/// Monotonic semi-global alignment of the locked spoken line against mushaf words.
	/// Replaces greedy K-skip look-ahead: insertions (Extra), deletions (Missing),
	/// and substitutions (Wrong) are chosen by DP so common words cannot shift the cursor.
	/// </summary>
	public static class MonotonicTranscriptAligner
	{
		public const string RepeatedAyahNote = "Repeated earlier ayah.";

		public const int DefaultBand = 48;
		public const int WideBand = 128;

		private const int ScoreExact = 4;
		private const int ScoreExactLong = 5;
		private const int ScoreSoft = 3;
		private const int ScoreSub = -1;
		private const int ScoreExtra = -2;
		private const int ScoreMissOpen = -3;
		private const int ScoreMissExtend = -2;
		private const int ScoreMissNear = -10;
		private const int NegInf = -1_000_000;

		private const byte MvNone = 0;
		private const byte MvMatch = 1;
		private const byte MvSoft = 2;
		private const byte MvSub = 3;
		private const byte MvDel = 4;
		private const byte MvIns = 5;
		private const byte MvCompound = 6;

		public static WordComparisonResult Align(
			IReadOnlyList<SessionWord> expectedWords,
			int startExpectedIndex,
			IReadOnlyList<string> spokenTokens)
		{
			ArgumentNullException.ThrowIfNull(expectedWords);
			ArgumentNullException.ThrowIfNull(spokenTokens);

			var start = Math.Max(0, startExpectedIndex);
			var evaluations = new List<WordEvaluation>();
			start = EmitLeadingMarkers(expectedWords, start, evaluations);

			var spoken = NormalizeSpoken(spokenTokens);
			if (spoken.Count == 0)
			{
				WordEvaluationMessageFactory.ApplyMessages(evaluations);
				return new WordComparisonResult { Evaluations = evaluations, NewCursor = start };
			}

			if (start >= expectedWords.Count)
			{
				foreach (var token in spoken)
				{
					evaluations.Add(MakeEval(
						expectedWords.Count > 0 ? expectedWords[^1].GlobalIndex : -1,
						"",
						token.Raw,
						WordStatus.Extra,
						[Pronunciation("Extra word beyond expected text.")]));
				}

				WordEvaluationMessageFactory.ApplyMessages(evaluations);
				return new WordComparisonResult { Evaluations = evaluations, NewCursor = start };
			}

			var units = BuildUnits(expectedWords, start, spoken.Count);
			if (units.Count == 0)
			{
				foreach (var token in spoken)
				{
					evaluations.Add(MakeEval(
						expectedWords[^1].GlobalIndex,
						"",
						token.Raw,
						WordStatus.Extra,
						[Pronunciation("Extra word beyond expected text.")]));
				}

				WordEvaluationMessageFactory.ApplyMessages(evaluations);
				return new WordComparisonResult { Evaluations = evaluations, NewCursor = expectedWords.Count };
			}

			if (TryAyahResay(expectedWords, start, spoken, out var resayEvals, out var resaySpokenUsed)
			    && resayEvals.Count > 0)
			{
				evaluations.AddRange(resayEvals);
				var remaining = spoken.Skip(resaySpokenUsed).ToList();
				if (remaining.Count > 0)
				{
					var rest = Align(expectedWords, start, remaining.Select(t => t.Raw).ToList());
					evaluations.AddRange(rest.Evaluations);
					var collapsedResay = CollapseEvaluations(evaluations);
					WordEvaluationMessageFactory.ApplyMessages(collapsedResay);
					return new WordComparisonResult
					{
						Evaluations = collapsedResay,
						NewCursor = rest.NewCursor
					};
				}

				var collapsedOnly = CollapseEvaluations(evaluations);
				WordEvaluationMessageFactory.ApplyMessages(collapsedOnly);
				return new WordComparisonResult { Evaluations = collapsedOnly, NewCursor = start };
			}

			var path = AlignPath(units, spoken, DefaultBand);
			if (NeedsWiderBand(path, spoken.Count, units.Count))
				path = AlignPath(units, spoken, WideBand);

			var aligned = Materialize(expectedWords, units, spoken, path, start);
			evaluations.AddRange(HealOccupancy(expectedWords, spoken, aligned.Evals));

			var collapsed = CollapseEvaluations(evaluations);
			AnnotateAyahResay(expectedWords, start, collapsed);
			WordEvaluationMessageFactory.ApplyMessages(collapsed);

			return new WordComparisonResult
			{
				Evaluations = collapsed,
				NewCursor = aligned.NewCursor
			};
		}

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

		private static AlignmentPath AlignPath(
			IReadOnlyList<ExpectedUnit> units,
			IReadOnlyList<SpokenToken> spoken,
			int band)
		{
			var m = spoken.Count;
			var n = units.Count;
			var nUsed = Math.Min(n, m + band);
			var cols = nUsed + 1;
			var score = new int[m + 1, cols];
			var move = new byte[m + 1, cols];
			var consume = new byte[m + 1, cols];

			for (var i = 0; i <= m; i++)
			{
				for (var j = 0; j <= nUsed; j++)
					score[i, j] = NegInf;
			}

			score[0, 0] = 0;

			var kind = new MatchKind[m, nUsed];
			var near = new bool[m, nUsed];
			for (var si = 0; si < m; si++)
			{
				var ujLo = Math.Max(0, si - band);
				var ujHi = Math.Min(nUsed, si + band + 1);
				for (var uj = ujLo; uj < ujHi; uj++)
				{
					var knd = Classify(units[uj], spoken[si]);
					kind[si, uj] = knd;
					near[si, uj] = knd == MatchKind.None && IsNearMiss(units[uj], spoken[si]);
				}
			}

			var maxInitMiss = Math.Min(nUsed, band);
			for (var j = 1; j <= maxInitMiss; j++)
			{
				var nearInit = m > 0 && near[0, j - 1];
				score[0, j] = score[0, j - 1]
					+ (nearInit ? ScoreMissNear : (j == 1 ? ScoreMissOpen : ScoreMissExtend));
				move[0, j] = MvDel;
			}

			for (var i = 1; i <= m; i++)
			{
				score[i, 0] = i * ScoreExtra;
				move[i, 0] = MvIns;
				consume[i, 0] = 1;

				var jLo = Math.Max(1, i - band);
				var jHi = Math.Min(nUsed, i + band);
				for (var j = jLo; j <= jHi; j++)
				{
					var best = NegInf;
					byte bestMv = MvNone;
					byte bestK = 1;

					var ins = score[i - 1, j];
					if (ins > NegInf / 2)
					{
						var s = ins + ScoreExtra;
						if (s > best)
						{
							best = s;
							bestMv = MvIns;
							bestK = 1;
						}
					}

					var del = score[i, j - 1];
					if (del > NegInf / 2)
					{
						var inGap = move[i, j - 1] == MvDel;
						var missCost = near[i - 1, j - 1]
							? ScoreMissNear
							: inGap ? ScoreMissExtend : ScoreMissOpen;
						var s = del + missCost;
						if (s > best)
						{
							best = s;
							bestMv = MvDel;
							bestK = 0;
						}
					}

					var unitJ = units[j - 1];
					var kParts = Math.Max(1, unitJ.Subs.Count);

					if (kParts == 1)
					{
						var diag = score[i - 1, j - 1];
						if (diag > NegInf / 2)
						{
							var matchKind = kind[i - 1, j - 1];
							var s = diag + ScoreOf(matchKind, spoken[i - 1].Norm.Length, unitJ.Norm.Length);
							if (s >= best)
							{
								best = s;
								bestMv = matchKind switch
								{
									MatchKind.Exact => MvMatch,
									MatchKind.Soft => MvSoft,
									_ => MvSub
								};
								bestK = 1;
							}
						}
					}
					else
					{
						if (i >= kParts)
						{
							var origin = score[i - kParts, j - 1];
							if (origin > NegInf / 2)
							{
								var allOk = true;
								var anySoft = false;
								var scoreSum = 0;
								for (var p = 0; p < kParts; p++)
								{
									var tok = spoken[i - kParts + p];
									var subNorm = ArabicNormalizer.Normalize(unitJ.Subs[p]);
									var subKind = ClassifyRaw(unitJ.Subs[p], subNorm, tok);
									if (subKind == MatchKind.None)
									{
										allOk = false;
										break;
									}

									if (subKind == MatchKind.Soft)
										anySoft = true;
									scoreSum += ScoreOf(subKind, tok.Norm.Length, subNorm.Length);
								}

								if (allOk)
								{
									var s = origin + scoreSum;
									if (s >= best)
									{
										best = s;
										bestMv = anySoft ? MvSoft : MvCompound;
										bestK = (byte)kParts;
									}
								}
							}
						}

						var diag1 = score[i - 1, j - 1];
						if (diag1 > NegInf / 2)
						{
							var s = diag1 + ScoreSub;
							if (s > best)
							{
								best = s;
								bestMv = MvSub;
								bestK = 1;
							}
						}
					}

					if (best > NegInf / 2)
					{
						score[i, j] = best;
						move[i, j] = bestMv;
						consume[i, j] = bestK;
					}
				}
			}

			var bestJ = 0;
			var bestScore = score[m, 0];
			for (var j = 1; j <= nUsed; j++)
			{
				if (score[m, j] > bestScore)
				{
					bestScore = score[m, j];
					bestJ = j;
				}
			}

			var steps = new List<PathStep>();
			var ci = m;
			var cj = bestJ;
			while (ci > 0 || cj > 0)
			{
				var mv = move[ci, cj];
				if (mv == MvNone)
				{
					if (ci > 0)
					{
						steps.Add(new PathStep(MvIns, 1, 0));
						ci--;
						continue;
					}

					if (cj > 0)
					{
						steps.Add(new PathStep(MvDel, 0, 1));
						cj--;
						continue;
					}

					break;
				}

				if (mv == MvDel)
				{
					steps.Add(new PathStep(MvDel, 0, 1));
					cj--;
					continue;
				}

				if (mv == MvIns)
				{
					steps.Add(new PathStep(MvIns, 1, 0));
					ci--;
					continue;
				}

				var k = Math.Max(1, (int)consume[ci, cj]);
				if (k > ci)
					k = ci;
				steps.Add(new PathStep(mv, k, 1));
				ci -= k;
				cj -= 1;
			}

			steps.Reverse();
			return new AlignmentPath(steps, bestJ, bestScore);
		}

		private static bool NeedsWiderBand(AlignmentPath path, int spokenCount, int unitCount) =>
			path.ConsumedUnits >= Math.Min(unitCount, spokenCount + DefaultBand) - 1
			&& DefaultBand < WideBand
			&& unitCount > DefaultBand;

		private static (List<WordEvaluation> Evals, int NewCursor, int LastUnitIndex) Materialize(
			IReadOnlyList<SessionWord> expectedWords,
			IReadOnlyList<ExpectedUnit> units,
			IReadOnlyList<SpokenToken> spoken,
			AlignmentPath path,
			int startListIndex)
		{
			var evals = new List<WordEvaluation>();
			var si = 0;
			var uj = 0;
			var lastList = startListIndex - 1;

			foreach (var step in path.Steps)
			{
				if (step.Move == MvIns)
				{
					var tok = spoken[si];
					var host = uj < units.Count
						? units[uj].Word
						: expectedWords[Math.Max(0, expectedWords.Count - 1)];
					var beyond = uj >= units.Count;
					evals.Add(MakeEval(
						host.GlobalIndex,
						beyond ? "" : (host.Text ?? ""),
						tok.Raw,
						WordStatus.Extra,
						[Pronunciation(beyond ? "Extra word beyond expected text." : "Extra word.")]));
					si += 1;
					continue;
				}

				if (step.Move == MvDel)
				{
					var unit = units[uj];
					EmitPassedMarkers(expectedWords, lastList + 1, unit.ListIndex, evals);
					evals.Add(MakeEval(
						unit.Word.GlobalIndex,
						unit.Word.Text ?? "",
						"",
						WordStatus.Missing,
						[Pronunciation("Skipped or missed word.")]));
					lastList = unit.ListIndex;
					uj += 1;
					continue;
				}

				var u = units[uj];
				EmitPassedMarkers(expectedWords, lastList + 1, u.ListIndex, evals);
				var taken = new List<string>();
				for (var t = 0; t < step.SpokenCount && si < spoken.Count; t++)
				{
					taken.Add(spoken[si].Raw);
					si++;
				}

				var combined = string.Join(" ", taken);
				if (step.Move is MvMatch or MvSoft or MvCompound)
				{
					var soft = step.Move == MvSoft;
					evals.Add(MakeEval(
						u.Word.GlobalIndex,
						u.Word.Text ?? "",
						combined,
						WordStatus.Correct,
						BuildNotes(u.Imlaei, combined, soft)));
				}
				else
				{
					evals.Add(MakeEval(
						u.Word.GlobalIndex,
						u.Word.Text ?? "",
						combined,
						WordStatus.Wrong,
						[Pronunciation("Different word.")]));
				}

				lastList = u.ListIndex;
				uj += 1;
			}

			while (si < spoken.Count)
			{
				var tok = spoken[si++];
				evals.Add(MakeEval(
					expectedWords[^1].GlobalIndex,
					"",
					tok.Raw,
					WordStatus.Extra,
					[Pronunciation("Extra word beyond expected text.")]));
			}

			var cursor = lastList + 1;
			cursor = EmitPassedMarkers(expectedWords, cursor, expectedWords.Count, evals, stopAtRecitable: true);
			return (evals, cursor, uj - 1);
		}

		/// <summary>
		/// If the locked line still has an unused exact/soft match for a Missing mushaf word,
		/// assign that token (Correct) instead of leaving a false skip. Never steal a token
		/// already used as Correct/Wrong. Search every unused token after earlier owners
		/// (DP may have assigned a later mushaf word to an earlier spoken slot).
		/// </summary>
		private static List<WordEvaluation> HealOccupancy(
			IReadOnlyList<SessionWord> expectedWords,
			IReadOnlyList<SpokenToken> spoken,
			List<WordEvaluation> evals)
		{
			if (spoken.Count == 0 || evals.Count == 0)
				return evals;
			if (evals.All(e => e.Status != WordStatus.Missing))
				return evals;

			var used = new bool[spoken.Count];
			var owner = new int[spoken.Count];
			Array.Fill(owner, int.MinValue);
			var extraAt = new int[spoken.Count];
			Array.Fill(extraAt, -1);

			var si = 0;
			for (var ei = 0; ei < evals.Count; ei++)
			{
				var e = evals[ei];
				if (e.Status is not (WordStatus.Correct or WordStatus.Wrong or WordStatus.Extra))
					continue;

				foreach (var _ in Tokenize(e.SpokenWord))
				{
					if (si >= spoken.Count)
						break;

					if (e.Status is WordStatus.Correct or WordStatus.Wrong)
					{
						used[si] = true;
						owner[si] = e.WordIndex;
					}
					else
						extraAt[si] = ei;

					si++;
				}
			}

			var byIndex = new Dictionary<int, SessionWord>(expectedWords.Count);
			foreach (var w in expectedWords)
				byIndex.TryAdd(w.GlobalIndex, w);

			var drop = new HashSet<int>();
			for (var ei = 0; ei < evals.Count; ei++)
			{
				var e = evals[ei];
				if (e.Status != WordStatus.Missing)
					continue;
				if (!byIndex.TryGetValue(e.WordIndex, out var word) || IsMarkerOnly(word))
					continue;

				var lo = -1;
				for (var i = 0; i < spoken.Count; i++)
				{
					if (!used[i])
						continue;
					if (owner[i] < e.WordIndex && i > lo)
						lo = i;
				}

				for (var i = lo + 1; i < spoken.Count; i++)
				{
					if (used[i])
						continue;

					var kind = ClassifyRaw(ImlaeiOf(word), ExpectedNorm(word), spoken[i]);
					if (kind is not (MatchKind.Exact or MatchKind.Soft))
						continue;

					evals[ei] = MakeEval(
						e.WordIndex,
						word.Text ?? "",
						spoken[i].Raw,
						WordStatus.Correct,
						BuildNotes(ImlaeiOf(word), spoken[i].Raw, kind == MatchKind.Soft));
					used[i] = true;
					owner[i] = e.WordIndex;
					if (extraAt[i] >= 0)
						drop.Add(extraAt[i]);
					extraAt[i] = -1;
					break;
				}
			}

			if (drop.Count == 0)
				return evals;

			return evals.Where((_, i) => !drop.Contains(i)).ToList();
		}

		private static bool TryAyahResay(
			IReadOnlyList<SessionWord> expectedWords,
			int fromEi,
			IReadOnlyList<SpokenToken> spoken,
			out List<WordEvaluation> evals,
			out int spokenUsed)
		{
			evals = [];
			spokenUsed = 0;
			if (fromEi <= 0 || spoken.Count == 0)
				return false;

			var starts = FindAyahStartsBehind(expectedWords, fromEi, maxAyahs: 2);
			if (starts.Count == 0)
				return false;

			var first = spoken[0];
			var candidates = new List<int>();
			foreach (var start in starts)
			{
				if (start >= fromEi)
					continue;
				var w = expectedWords[start];
				if (ArabicNormalizer.LettersMatchExactPrecomputed(
					    ImlaeiOf(w), ExpectedNorm(w), first.Raw, first.Norm))
					candidates.Add(start);
			}

			if (candidates.Count == 0)
				return false;

			int? accepted = null;
			var confirmed = false;
			if (spoken.Count >= 2)
			{
				foreach (var start in candidates)
				{
					var nextIdx = FindNextRecitableIndex(expectedWords, start + 1);
					if (nextIdx is null)
						continue;
					var nxt = expectedWords[nextIdx.Value];
					if (ArabicNormalizer.LettersMatchExactPrecomputed(
						    ImlaeiOf(nxt), ExpectedNorm(nxt), spoken[1].Raw, spoken[1].Norm))
					{
						accepted = start;
						confirmed = true;
						break;
					}
				}
			}
			else
			{
				var pool = new List<int> { fromEi };
				pool.AddRange(starts);
				foreach (var start in candidates)
				{
					var hits = 0;
					foreach (var i in pool.Distinct())
					{
						if (i < 0 || i >= expectedWords.Count)
							continue;
						if (ArabicNormalizer.LettersMatchExactPrecomputed(
							    ImlaeiOf(expectedWords[i]),
							    ExpectedNorm(expectedWords[i]),
							    first.Raw,
							    first.Norm))
							hits++;
					}

					if (hits == 1)
					{
						accepted = start;
						break;
					}
				}
			}

			if (accepted is null)
				return false;

			var ayahStart = accepted.Value;
			var surah = expectedWords[ayahStart].SurahNumber;
			var ayah = expectedWords[ayahStart].AyahNumber;
			var taken = new List<string> { first.Raw };
			var si = 1;
			var mushafPos = ayahStart + 1;

			if (confirmed && spoken.Count > 1)
			{
				taken.Add(spoken[1].Raw);
				si = 2;
				if (FindNextRecitableIndex(expectedWords, ayahStart + 1) is int confirmerIdx)
					mushafPos = confirmerIdx + 1;
			}

			while (si < spoken.Count)
			{
				var nextMushaf = FindNextRecitableIndex(expectedWords, mushafPos);
				if (nextMushaf is null)
					break;
				var w = expectedWords[nextMushaf.Value];
				if (w.SurahNumber != surah || w.AyahNumber != ayah)
					break;
				if (!ArabicNormalizer.LettersMatchExactPrecomputed(
					    ImlaeiOf(w), ExpectedNorm(w), spoken[si].Raw, spoken[si].Norm))
					break;
				taken.Add(spoken[si].Raw);
				si++;
				mushafPos = nextMushaf.Value + 1;
			}

			var host = expectedWords[fromEi];
			evals.Add(MakeEval(
				host.GlobalIndex,
				host.Text ?? "",
				string.Join(" ", taken),
				WordStatus.Extra,
				[Pronunciation(RepeatedAyahNote)]));
			spokenUsed = si;
			return true;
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

		private static void AnnotateAyahResay(
			IReadOnlyList<SessionWord> expectedWords,
			int startListIndex,
			List<WordEvaluation> evals)
		{
			if (evals.Count == 0)
				return;

			var extra = evals.FirstOrDefault(e => e.Status == WordStatus.Extra);
			if (extra is null)
				return;

			var spoken = extra.SpokenWord;
			if (string.IsNullOrWhiteSpace(spoken))
				return;

			var from = Math.Max(0, startListIndex);
			var starts = FindAyahStartsBehind(expectedWords, from, maxAyahs: 2);
			var spokenNorm = ArabicNormalizer.Normalize(spoken);
			foreach (var idx in starts)
			{
				if (idx >= from)
					continue;
				var w = expectedWords[idx];
				var imlaei = ImlaeiOf(w);
				var norm = ExpectedNorm(w);
				if (ArabicNormalizer.LettersMatchExactPrecomputed(imlaei, norm, spoken, spokenNorm))
				{
					if (!extra.Notes.Any(n => n.Message == RepeatedAyahNote))
						extra.Notes.Insert(0, Pronunciation(RepeatedAyahNote));
					return;
				}
			}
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
				first.Notes.Insert(0, Pronunciation(RepeatedAyahNote));
				first.Message = WordEvaluationMessageFactory.For(first.Status, first.Notes);
			}

			if (delta.All(e => e.WordIndex != first.WordIndex))
				delta.Insert(0, first);
			else
			{
				var existing = delta.First(e => e.WordIndex == first.WordIndex);
				if (!existing.Notes.Any(n => n.Message == RepeatedAyahNote))
				{
					existing.Notes.Insert(0, Pronunciation(RepeatedAyahNote));
					existing.Message = WordEvaluationMessageFactory.For(existing.Status, existing.Notes);
				}
			}
		}

		private static List<WordEvaluation> CollapseEvaluations(List<WordEvaluation> evaluations)
		{
			var extrasBeyond = new List<WordEvaluation>();
			var collapsed = evaluations
				.GroupBy(e => e.WordIndex)
				.Select(g =>
				{
					var list = g.ToList();
					var lastNonExtra = list.LastOrDefault(e => e.Status != WordStatus.Extra);
					var beyond = list.LastOrDefault(e =>
						e.Status == WordStatus.Extra
						&& e.Notes.Any(n => n.Message == "Extra word beyond expected text."));

					if (beyond is not null
					    && lastNonExtra is not null
					    && !string.IsNullOrEmpty(lastNonExtra.ExpectedWord))
					{
						extrasBeyond.AddRange(list.Where(e =>
							e.Status == WordStatus.Extra
							&& e.Notes.Any(n => n.Message == "Extra word beyond expected text.")));
					}
					else if (beyond is not null)
						return beyond;

					if (lastNonExtra is not null)
					{
						if (lastNonExtra.Status == WordStatus.Correct)
						{
							var spokenParts = list
								.Where(e => e.Status is WordStatus.Correct or WordStatus.Wrong)
								.Select(e => e.SpokenWord)
								.Where(s => !string.IsNullOrWhiteSpace(s))
								.ToList();
							if (spokenParts.Count > 1)
								lastNonExtra.SpokenWord = string.Join(" ", spokenParts);
						}

						return lastNonExtra;
					}

					return list.Last();
				})
				.ToList();

			collapsed.AddRange(extrasBeyond);
			return collapsed
				.OrderBy(e => e.WordIndex)
				.ThenBy(e => e.Status == WordStatus.Extra ? 0 : 1)
				.ToList();
		}

		private static int EmitLeadingMarkers(
			IReadOnlyList<SessionWord> expectedWords,
			int start,
			List<WordEvaluation> evals) =>
			EmitPassedMarkers(expectedWords, start, expectedWords.Count, evals, stopAtRecitable: true);

		private static int EmitPassedMarkers(
			IReadOnlyList<SessionWord> expectedWords,
			int fromInclusive,
			int toExclusive,
			List<WordEvaluation> evals,
			bool stopAtRecitable = false)
		{
			var i = Math.Max(0, fromInclusive);
			var end = Math.Min(expectedWords.Count, toExclusive);
			while (i < end)
			{
				if (IsMarkerOnly(expectedWords[i]))
				{
					evals.Add(MakeEval(
						expectedWords[i].GlobalIndex,
						expectedWords[i].Text ?? "",
						"",
						WordStatus.Correct,
						[]));
					i++;
					continue;
				}

				if (stopAtRecitable)
					break;

				i++;
			}

			return i;
		}

		private static List<ExpectedUnit> BuildUnits(
			IReadOnlyList<SessionWord> expectedWords,
			int from,
			int spokenCount)
		{
			var cap = Math.Min(expectedWords.Count, from + spokenCount + WideBand + 8);
			var units = new List<ExpectedUnit>(Math.Max(0, cap - from));
			for (var i = from; i < cap; i++)
			{
				var w = expectedWords[i];
				if (IsMarkerOnly(w))
					continue;

				var imlaei = ImlaeiOf(w);
				IReadOnlyList<string> subs;
				if (imlaei.IndexOfAny([' ', '\u00A0', '\t', '\r', '\n']) < 0)
					subs = [imlaei];
				else
				{
					var extracted = WordComparisonEngine.ExtractRecitableSubWords(imlaei);
					subs = extracted.Count > 0 ? extracted : [imlaei];
				}

				units.Add(new ExpectedUnit(
					i,
					w,
					imlaei,
					ExpectedNorm(w),
					subs));
			}

			return units;
		}

		private static List<SpokenToken> NormalizeSpoken(IReadOnlyList<string> spokenTokens)
		{
			var list = new List<SpokenToken>(spokenTokens.Count);
			foreach (var raw in spokenTokens)
			{
				var t = raw?.Trim() ?? "";
				if (t.Length == 0)
					continue;
				list.Add(new SpokenToken(t, ArabicNormalizer.Normalize(t)));
			}

			return list;
		}

		private static MatchKind Classify(ExpectedUnit unit, SpokenToken spoken) =>
			ClassifyRaw(unit.Imlaei, unit.Norm, spoken);

		private static MatchKind ClassifyRaw(string imlaei, string expectedNorm, SpokenToken spoken)
		{
			if (string.IsNullOrWhiteSpace(imlaei) && spoken.Norm.Length == 0)
				return MatchKind.Exact;

			if (string.IsNullOrWhiteSpace(imlaei))
				return MatchKind.None;

			if (string.Equals(expectedNorm, spoken.Norm, StringComparison.Ordinal))
				return MatchKind.Exact;

			var match = ArabicNormalizer.MatchLettersPrecomputed(
				imlaei, expectedNorm, spoken.Raw, spoken.Norm);
			if (match.IsMatch)
				return match.IsSoft ? MatchKind.Soft : MatchKind.Exact;

			if (IsSpokenLetterOvershoot(expectedNorm, spoken.Norm)
			    || IsSpokenLetterUndershoot(expectedNorm, spoken.Norm)
			    || IsAlPrefixSoftPair(expectedNorm, spoken.Norm))
				return MatchKind.Soft;

			return MatchKind.None;
		}

		private static int ScoreOf(MatchKind kind, int spokenLen, int expectedLen)
		{
			return kind switch
			{
				MatchKind.Exact when Math.Max(spokenLen, expectedLen) >= 4 => ScoreExactLong,
				MatchKind.Exact => ScoreExact,
				MatchKind.Soft => ScoreSoft,
				_ => ScoreSub
			};
		}

		private static bool IsNearMiss(ExpectedUnit unit, SpokenToken spoken)
		{
			var a = CollapseLetterDoubles(unit.Norm);
			var b = CollapseLetterDoubles(spoken.Norm);
			if (a.Length < 4 || b.Length < 4)
				return false;

			var common = 0;
			var limit = Math.Min(a.Length, b.Length);
			while (common < limit && a[common] == b[common])
				common++;

			return common >= 3;
		}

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

		private static bool IsSpokenLetterOvershoot(string expectedNorm, string spokenNorm)
		{
			if (expectedNorm.Length < 3 || spokenNorm.Length <= expectedNorm.Length)
				return false;
			if (!spokenNorm.StartsWith(expectedNorm, StringComparison.Ordinal))
				return false;
			var extra = spokenNorm.Length - expectedNorm.Length;
			return extra is >= 1 and <= 2;
		}

		private static bool IsSpokenLetterUndershoot(string expectedNorm, string spokenNorm)
		{
			if (spokenNorm.Length < 2 || expectedNorm.Length <= spokenNorm.Length)
				return false;
			if (!expectedNorm.StartsWith(spokenNorm, StringComparison.Ordinal))
				return false;

			var missing = expectedNorm.Length - spokenNorm.Length;
			if (missing is < 1 or > 2)
				return false;

			return missing == 1 || spokenNorm.Length >= 3;
		}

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

		private static bool IsMarkerOnly(SessionWord word) =>
			!string.IsNullOrWhiteSpace(word.Text)
			&& (ArabicNormalizer.IsNonRecitableMarker(word.Text)
			    || ArabicNormalizer.IsNonRecitableMarker(word.ImlaeiText));

		private static string ImlaeiOf(SessionWord word) =>
			!string.IsNullOrWhiteSpace(word.ImlaeiText) ? word.ImlaeiText : (word.Text ?? "");

		private static string ExpectedNorm(SessionWord word) =>
			!string.IsNullOrEmpty(word.NormalizedText)
				? word.NormalizedText
				: ArabicNormalizer.Normalize(ImlaeiOf(word));

		private static EvaluationNote Pronunciation(string message) =>
			new() { Type = EvaluationNoteType.Pronunciation, Message = message };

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
				notes.Add(Pronunciation("Minor form difference"));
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

		private readonly record struct SpokenToken(string Raw, string Norm);

		private readonly record struct ExpectedUnit(
			int ListIndex,
			SessionWord Word,
			string Imlaei,
			string Norm,
			IReadOnlyList<string> Subs);

		private readonly record struct PathStep(byte Move, int SpokenCount, int UnitCount);

		private sealed record AlignmentPath(List<PathStep> Steps, int ConsumedUnits, int Score);

		private enum MatchKind
		{
			None,
			Exact,
			Soft
		}
	}
}
