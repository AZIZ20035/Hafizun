using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;
using Hafizun.Features.Recitation.Models;

namespace Hafizun.Features.Recitation.Services
{
		/// <summary>
		/// Occupancy-constrained semi-global affine-gap alignment (Gotoh / Needleman–Wunsch).
		/// Scoring rules: <c>.docs/COMPARISON_ENGINE_EDGE_CASES.txt</c>.
		/// Spoken is fully consumed. Unused expected suffix stays Hidden.
		/// A mushaf word that still matches an unused spoken token is never Missing.
		/// </summary>
		public static class TranscriptAligner
		{
		public const string RepeatedAyahNote = "Repeated earlier ayah.";

		/// <summary>
		/// Extra expected units beyond spoken count. Caps DP width so the rest of
		/// a long surah stays Hidden; not a greedy look-ahead skip.
		/// </summary>
		public const int ExpectedHorizon = 48;

		private const int ScoreExact = 8;
		private const int ScoreExactLong = 12;
		private const int ScoreSoft = 5;
		private const int ScoreSub = -2;
		private const int ScoreSubParticle = -12;
		private const int ScoreCompound = 14;
		private const int OpenIns = -3;
		private const int ExtIns = -1;
		private const int OpenDel = -4;
		private const int ExtDel = -1;
		private const int DistinctiveLen = 4;
		private const int ParticleNormLen = 2;
		private const int NegInf = -1_000_000;

		private const byte MvNone = 0;
		private const byte MvMatch = 1;
		private const byte MvIns = 2;
		private const byte MvDel = 3;

		public static WordComparisonResult Align(
			IReadOnlyList<SessionWord> expectedWords,
			int startExpectedIndex,
			IReadOnlyList<string> spokenTokens)
		{
			ArgumentNullException.ThrowIfNull(expectedWords);
			ArgumentNullException.ThrowIfNull(spokenTokens);

			var start = Math.Max(0, startExpectedIndex);
			var evaluations = new List<WordEvaluation>();
			start = EmitMarkers(expectedWords, start, evaluations);

			var spoken = NormalizeSpoken(spokenTokens);
			if (spoken.Count == 0)
			{
				WordEvaluationMessageFactory.ApplyMessages(evaluations);
				return new WordComparisonResult { Evaluations = evaluations, NewCursor = start };
			}

			if (start >= expectedWords.Count)
			{
				foreach (var token in spoken)
					evaluations.Add(MakeExtra(expectedWords, expectedWords.Count, token.Raw, beyondEnd: true));

				WordEvaluationMessageFactory.ApplyMessages(evaluations);
				return new WordComparisonResult { Evaluations = evaluations, NewCursor = start };
			}

			if (TryAyahResay(expectedWords, start, spoken, out var resayEvals, out var resayUsed)
			    && resayEvals.Count > 0)
			{
				evaluations.AddRange(resayEvals);
				if (resayUsed >= spoken.Count)
				{
					var collapsedResay = CollapseEvaluations(evaluations);
					WordEvaluationMessageFactory.ApplyMessages(collapsedResay);
					return new WordComparisonResult { Evaluations = collapsedResay, NewCursor = start };
				}

				var rest = Align(
					expectedWords,
					start,
					spoken.Skip(resayUsed).Select(t => t.Raw).ToList());
				evaluations.AddRange(rest.Evaluations);
				var collapsedRest = CollapseEvaluations(evaluations);
				WordEvaluationMessageFactory.ApplyMessages(collapsedRest);
				return new WordComparisonResult
				{
					Evaluations = collapsedRest,
					NewCursor = rest.NewCursor
				};
			}

			var units = BuildUnits(expectedWords, start, spoken.Count);
			if (units.Count == 0)
			{
				foreach (var token in spoken)
					evaluations.Add(MakeExtra(expectedWords, expectedWords.Count, token.Raw, beyondEnd: true));

				WordEvaluationMessageFactory.ApplyMessages(evaluations);
				return new WordComparisonResult
				{
					Evaluations = evaluations,
					NewCursor = expectedWords.Count
				};
			}

			var path = AlignPath(units, spoken);
			evaluations.AddRange(Materialize(expectedWords, units, spoken, path, start));
			ReclaimStrandedTokens(expectedWords, evaluations);
			var collapsed = CollapseEvaluations(evaluations);
			WordEvaluationMessageFactory.ApplyMessages(collapsed);
			return new WordComparisonResult
			{
				Evaluations = collapsed,
				NewCursor = path.NewCursor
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
			IReadOnlyList<SpokenToken> spoken)
		{
			var m = spoken.Count;
			var n = units.Count;
			var nUsed = Math.Min(n, m + ExpectedHorizon);
			var cols = nUsed + 1;

			var match = new int[m + 1, cols];
			var ins = new int[m + 1, cols];
			var del = new int[m + 1, cols];
			var matchFrom = new byte[m + 1, cols];
			var insFrom = new byte[m + 1, cols];
			var delFrom = new byte[m + 1, cols];
			var consume = new byte[m + 1, cols];
			var kindAt = new MatchKind[m + 1, cols];

			FillNegInf(match, m, cols);
			FillNegInf(ins, m, cols);
			FillNegInf(del, m, cols);

			match[0, 0] = 0;

			for (var i = 1; i <= m; i++)
			{
				ins[i, 0] = OpenIns + (i - 1) * ExtIns;
				insFrom[i, 0] = i == 1 ? MvMatch : MvIns;
				consume[i, 0] = 1;
			}

			var pairKind = new MatchKind[m, nUsed];
			var compoundK = new byte[m, nUsed];
			for (var si = 0; si < m; si++)
			{
				for (var uj = 0; uj < nUsed; uj++)
				{
					pairKind[si, uj] = Classify(units[uj], spoken[si]);
					compoundK[si, uj] = CompoundConsume(units[uj], spoken, si);
				}
			}

			var occupiable = new bool[m + 1, nUsed];
			for (var uj = 0; uj < nUsed; uj++)
			{
				for (var si = m - 1; si >= 0; si--)
				{
					var hit = pairKind[si, uj] is MatchKind.Exact or MatchKind.Soft
					          || compoundK[si, uj] > 1;
					occupiable[si, uj] = hit || occupiable[si + 1, uj];
				}
			}

			for (var j = 1; j <= nUsed; j++)
			{
				if (!CanDelete(units[j - 1], spoken, spokenIndex: 0, occupiable[0, j - 1]))
					break;

				del[0, j] = j == 1 ? OpenDel : del[0, j - 1] + ExtDel;
				if (del[0, j] <= NegInf / 2)
					break;

				delFrom[0, j] = j == 1 ? MvMatch : MvDel;
			}

			for (var i = 1; i <= m; i++)
			{
				for (var j = 1; j <= nUsed; j++)
				{
					var uj = j - 1;
					var si = i - 1;
					var kind = pairKind[si, uj];
					var bestPrev = Max3(match[i - 1, j - 1], ins[i - 1, j - 1], del[i - 1, j - 1], out var prevMat);
					var oneScore = bestPrev + PairScore(kind, units[uj], spoken[si]);
					match[i, j] = oneScore;
					matchFrom[i, j] = prevMat;
					consume[i, j] = 1;
					kindAt[i, j] = kind == MatchKind.None ? MatchKind.None : kind;

					for (var ck = 2; ck <= i && ck <= 6; ck++)
					{
						var startSi = i - ck;
						if (compoundK[startSi, uj] != ck)
							continue;

						var cPrev = Max3(match[startSi, j - 1], ins[startSi, j - 1], del[startSi, j - 1], out var cMat);
						var cScore = cPrev + ScoreCompound + (ck - 2);
						if (cScore > match[i, j])
						{
							match[i, j] = cScore;
							matchFrom[i, j] = cMat;
							consume[i, j] = (byte)ck;
							kindAt[i, j] = MatchKind.Exact;
						}
					}

					var insFromMatch = match[i - 1, j] + OpenIns;
					var insFromIns = ins[i - 1, j] + ExtIns;
					var insFromDel = del[i - 1, j] + OpenIns;
					if (insFromMatch >= insFromIns && insFromMatch >= insFromDel)
					{
						ins[i, j] = insFromMatch;
						insFrom[i, j] = MvMatch;
					}
					else if (insFromIns >= insFromDel)
					{
						ins[i, j] = insFromIns;
						insFrom[i, j] = MvIns;
					}
					else
					{
						ins[i, j] = insFromDel;
						insFrom[i, j] = MvDel;
					}

					if (!CanDelete(units[uj], spoken, i, occupiable[i, uj]))
					{
						del[i, j] = NegInf;
						continue;
					}

					var delFromMatch = match[i, j - 1] + OpenDel;
					var delFromDel = del[i, j - 1] + ExtDel;
					var delFromIns = ins[i, j - 1] + OpenDel;
					if (delFromMatch >= delFromDel && delFromMatch >= delFromIns)
					{
						del[i, j] = delFromMatch;
						delFrom[i, j] = MvMatch;
					}
					else if (delFromDel >= delFromIns)
					{
						del[i, j] = delFromDel;
						delFrom[i, j] = MvDel;
					}
					else
					{
						del[i, j] = delFromIns;
						delFrom[i, j] = MvDel;
					}
				}
			}

			var bestJ = 0;
			var bestMat = MvMatch;
			var bestScore = match[m, 0];
			if (ins[m, 0] > bestScore)
			{
				bestScore = ins[m, 0];
				bestMat = MvIns;
			}

			for (var j = 1; j <= nUsed; j++)
			{
				if (match[m, j] > bestScore || (match[m, j] == bestScore && j > bestJ && bestMat != MvIns))
				{
					bestScore = match[m, j];
					bestJ = j;
					bestMat = MvMatch;
				}

				if (ins[m, j] > bestScore)
				{
					bestScore = ins[m, j];
					bestJ = j;
					bestMat = MvIns;
				}
			}

			var ops = Traceback(m, bestJ, bestMat, matchFrom, insFrom, delFrom, consume, kindAt);
			return new AlignmentPath(ops);
		}

		private static List<Op> Traceback(
			int i,
			int j,
			byte mat,
			byte[,] matchFrom,
			byte[,] insFrom,
			byte[,] delFrom,
			byte[,] consume,
			MatchKind[,] kindAt)
		{
			var ops = new List<Op>();
			while (i > 0 || j > 0)
			{
				if (i == 0 && j == 0)
					break;

				if (mat == MvIns || (i > 0 && j == 0))
				{
					var from = j == 0 ? insFrom[i, 0] : insFrom[i, j];
					ops.Add(new Op(OpKind.Insert, UnitIndex: j - 1, SpokenIndex: i - 1, SpokenCount: 1, MatchKind.None));
					mat = from;
					i--;
					continue;
				}

				if (mat == MvDel || (j > 0 && i == 0))
				{
					var from = delFrom[i, j];
					ops.Add(new Op(OpKind.Delete, UnitIndex: j - 1, SpokenIndex: i, SpokenCount: 0, MatchKind.None));
					mat = from;
					j--;
					continue;
				}

				var k = Math.Max((byte)1, consume[i, j]);
				var kind = kindAt[i, j];
				ops.Add(new Op(
					kind is MatchKind.Exact or MatchKind.Soft ? OpKind.Match : OpKind.Substitute,
					UnitIndex: j - 1,
					SpokenIndex: i - k,
					SpokenCount: k,
					kind));
				mat = matchFrom[i, j];
				i -= k;
				j--;
			}

			ops.Reverse();
			return ops;
		}

		private static List<WordEvaluation> Materialize(
			IReadOnlyList<SessionWord> expectedWords,
			IReadOnlyList<ExpectedUnit> units,
			IReadOnlyList<SpokenToken> spoken,
			AlignmentPath path,
			int start)
		{
			var evals = new List<WordEvaluation>();
			var ei = start;
			foreach (var op in path.Ops)
			{
				ei = EmitMarkers(expectedWords, ei, evals);
				switch (op.Kind)
				{
					case OpKind.Insert:
					{
						var token = spoken[op.SpokenIndex].Raw;
						evals.Add(MakeExtra(expectedWords, ei, token, beyondEnd: ei >= expectedWords.Count));
						break;
					}
					case OpKind.Delete:
					{
						var unit = units[op.UnitIndex];
						ei = Math.Max(ei, unit.ExpectedIndex);
						ei = EmitMarkers(expectedWords, ei, evals);
						var word = expectedWords[unit.ExpectedIndex];
						evals.Add(MakeEval(
							word.GlobalIndex,
							word.Text ?? "",
							"",
							WordStatus.Missing,
							[Pronunciation("Skipped or missed word.")]));
						ei = unit.ExpectedIndex + 1;
						break;
					}
					default:
					{
						var unit = units[op.UnitIndex];
						ei = Math.Max(ei, unit.ExpectedIndex);
						ei = EmitMarkers(expectedWords, ei, evals);
						var word = expectedWords[unit.ExpectedIndex];
						var spokenText = JoinSpoken(spoken, op.SpokenIndex, op.SpokenCount);
						if (op.Kind == OpKind.Match)
						{
							evals.Add(MakeEval(
								word.GlobalIndex,
								word.Text ?? "",
								spokenText,
								WordStatus.Correct,
								BuildNotes(unit.Imlaei, spokenText, op.Match == MatchKind.Soft)));
						}
						else
						{
							evals.Add(MakeEval(
								word.GlobalIndex,
								word.Text ?? "",
								spokenText,
								WordStatus.Wrong,
								[Pronunciation("Different word.")]));
						}

						ei = unit.ExpectedIndex + 1;
						break;
					}
				}
			}

			ei = EmitMarkers(expectedWords, ei, evals);
			path.NewCursor = ei;
			return evals;
		}

		private static List<ExpectedUnit> BuildUnits(
			IReadOnlyList<SessionWord> expectedWords,
			int from,
			int spokenCount)
		{
			var cap = Math.Min(expectedWords.Count, from + spokenCount + ExpectedHorizon);
			var units = new List<ExpectedUnit>(Math.Max(0, cap - from));
			for (var i = from; i < cap; i++)
			{
				var w = expectedWords[i];
				if (IsMarkerOnly(w))
					continue;

				var imlaei = ImlaeiOf(w);
				IReadOnlyList<string> subs = WordComparisonEngine.ExtractRecitableSubWords(imlaei);
				if (subs.Count == 0)
					subs = [imlaei];

				var isMuqattaat = MuqattaatRegistry.IsMuqattaatWord(expectedWords, i);
				if (isMuqattaat)
				{
					var names = MuqattaatRegistry.PrimaryLetterNames(ExpectedNorm(w));
					if (names is { Count: > 1 })
						subs = names;
				}

				units.Add(new ExpectedUnit(
					i,
					imlaei,
					ExpectedNorm(w),
					subs,
					isMuqattaat));
			}

			return units;
		}

		private static MatchKind Classify(ExpectedUnit unit, SpokenToken spoken)
		{
			var kind = ClassifyRaw(unit.Imlaei, unit.Norm, spoken);
			if (kind != MatchKind.None)
				return kind;

			if (unit.IsMuqattaat && MuqattaatRegistry.SpokenMatches(unit.Norm, spoken.Norm))
				return MatchKind.Soft;

			if (unit.Subs.Count == 1)
			{
				var subNorm = ArabicNormalizer.Normalize(unit.Subs[0]);
				kind = ClassifyRaw(unit.Subs[0], subNorm, spoken);
				if (kind != MatchKind.None)
					return kind;
			}

			return MatchKind.None;
		}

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

			return MatchKind.None;
		}

		private static byte CompoundConsume(
			ExpectedUnit unit,
			IReadOnlyList<SpokenToken> spoken,
			int startSi)
		{
			if (unit.Subs.Count <= 1 || startSi < 0 || startSi + unit.Subs.Count > spoken.Count)
				return 0;

			for (var i = 0; i < unit.Subs.Count; i++)
			{
				var subNorm = ArabicNormalizer.Normalize(unit.Subs[i]);
				var kind = ClassifyRaw(unit.Subs[i], subNorm, spoken[startSi + i]);
				if (kind is not (MatchKind.Exact or MatchKind.Soft))
					return 0;
			}

			return (byte)unit.Subs.Count;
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
			if (fromEi <= 0 || fromEi >= expectedWords.Count || spoken.Count == 0)
				return false;

			var current = expectedWords[fromEi];
			if (!IsMarkerOnly(current)
			    && ClassifyWord(current, spoken[0]) is MatchKind.Exact or MatchKind.Soft)
				return false;

			var starts = FindAyahStartsBehind(expectedWords, fromEi, maxAyahs: 2);
			if (starts.Count == 0)
				return false;

			int? accepted = null;
			foreach (var ayahStart in starts)
			{
				if (ClassifyWord(expectedWords[ayahStart], spoken[0]) != MatchKind.Exact)
					continue;

				if (spoken.Count >= 2
				    && FindNextRecitableIndex(expectedWords, ayahStart + 1) is int nextIdx
				    && ClassifyWord(expectedWords[nextIdx], spoken[1]) == MatchKind.Exact)
				{
					accepted = ayahStart;
					break;
				}

				accepted ??= ayahStart;
			}

			if (accepted is null)
				return false;

			var startIdx = accepted.Value;
			var ayah = expectedWords[startIdx].AyahNumber;
			var surah = expectedWords[startIdx].SurahNumber;
			var si = 0;
			for (var i = startIdx; i < fromEi && si < spoken.Count; i++)
			{
				var w = expectedWords[i];
				if (w.SurahNumber != surah || w.AyahNumber != ayah)
					break;
				if (IsMarkerOnly(w))
					continue;
				if (ClassifyWord(w, spoken[si]) is not (MatchKind.Exact or MatchKind.Soft))
					break;

				evals.Add(MakeEval(
					current.GlobalIndex,
					current.Text ?? "",
					spoken[si].Raw,
					WordStatus.Extra,
					[Pronunciation(RepeatedAyahNote)]));
				si++;
			}

			spokenUsed = si;
			return spokenUsed > 0;
		}

		private static List<int> FindAyahStartsBehind(
			IReadOnlyList<SessionWord> expectedWords,
			int fromEi,
			int maxAyahs)
		{
			var result = new List<int>();
			if (maxAyahs <= 0 || fromEi <= 0)
				return result;

			for (var i = fromEi - 1; i >= 0 && result.Count < maxAyahs; i--)
			{
				if (IsAyahStart(expectedWords, i))
					result.Add(i);
			}

			result.Reverse();
			return result;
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

		private static int? FindNextRecitableIndex(IReadOnlyList<SessionWord> expectedWords, int fromInclusive)
		{
			for (var i = fromInclusive; i < expectedWords.Count; i++)
			{
				if (!IsMarkerOnly(expectedWords[i]))
					return i;
			}

			return null;
		}

		private static MatchKind ClassifyWord(SessionWord word, SpokenToken spoken)
		{
			var imlaei = ImlaeiOf(word);
			var norm = ExpectedNorm(word);
			var kind = ClassifyRaw(imlaei, norm, spoken);
			if (kind != MatchKind.None)
				return kind;

			if (word.AyahNumber == 1
			    && MuqattaatRegistry.IsMuqattaatSurah(word.SurahNumber)
			    && MuqattaatRegistry.SpokenMatches(norm, spoken.Norm))
				return MatchKind.Soft;

			var subs = WordComparisonEngine.ExtractRecitableSubWords(imlaei);
			if (subs.Count == 1)
			{
				var subNorm = ArabicNormalizer.Normalize(subs[0]);
				return ClassifyRaw(subs[0], subNorm, spoken);
			}

			return MatchKind.None;
		}

		private static bool CanDelete(
			ExpectedUnit unit,
			IReadOnlyList<SpokenToken> spoken,
			int spokenIndex,
			bool occupiableFromHere)
		{
			if (occupiableFromHere)
				return false;
			if (spokenIndex < spoken.Count && IsNearMiss(unit, spoken[spokenIndex]))
				return false;
			return true;
		}

		private static bool IsNearMiss(ExpectedUnit unit, SpokenToken spoken)
		{
			if (Classify(unit, spoken) != MatchKind.None)
				return false;

			if (ArabicNormalizer.IsSimilarWord(unit.Imlaei, spoken.Raw))
				return true;

			var a = unit.Norm;
			var b = spoken.Norm;
			if (a.Length < 4 || b.Length < 4)
				return false;

			var common = 0;
			var limit = Math.Min(a.Length, b.Length);
			while (common < limit && a[common] == b[common])
				common++;

			return common >= 3;
		}

		private static int PairScore(MatchKind kind, ExpectedUnit unit, SpokenToken spoken)
		{
			if (kind == MatchKind.Exact)
				return unit.Norm.Length >= DistinctiveLen ? ScoreExactLong : ScoreExact;
			if (kind == MatchKind.Soft)
				return ScoreSoft;

			if (unit.Subs.Count > 1)
				return ScoreSub;

			// Short spoken particle vs a longer mushaf word: prefer Extra (hold cursor)
			// over Wrong-and-advance. True substitutions (الملك/المالك) stay ScoreSub.
			if (spoken.Norm.Length <= ParticleNormLen && unit.Norm.Length >= 3 && !IsNearMiss(unit, spoken))
				return ScoreSubParticle;

			return ScoreSub;
		}

		private static int Max3(int a, int b, int c, out byte which)
		{
			if (a >= b && a >= c)
			{
				which = MvMatch;
				return a;
			}

			if (b >= c)
			{
				which = MvIns;
				return b;
			}

			which = MvDel;
			return c;
		}

		private static void FillNegInf(int[,] grid, int m, int cols)
		{
			for (var i = 0; i <= m; i++)
			{
				for (var j = 0; j < cols; j++)
					grid[i, j] = NegInf;
			}
		}

		private static int EmitMarkers(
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

		/// <summary>
		/// Hard occupancy rule: a spoken token is consumed at most once, and a mushaf word that
		/// still Exact/Soft-matches an unused spoken token must never stay Missing. The DP can strand
		/// a matching token as an Extra (insert) while Deleting its word when the ASR locked words out
		/// of mushaf order (crossing alignment) — this reclaims that token so the word turns Correct.
		/// Fires only when a Missing word and a matching leftover Extra coexist; true skips have no
		/// matching Extra and are left Missing.
		/// </summary>
		private static void ReclaimStrandedTokens(
			IReadOnlyList<SessionWord> expectedWords,
			List<WordEvaluation> evals)
		{
			var missing = evals.Where(e => e.Status == WordStatus.Missing).ToList();
			if (missing.Count == 0)
				return;

			var extras = evals
				.Where(e => e.Status == WordStatus.Extra && !string.IsNullOrWhiteSpace(e.SpokenWord))
				.ToList();
			if (extras.Count == 0)
				return;

			var consumed = new List<WordEvaluation>();
			foreach (var miss in missing)
			{
				if (miss.WordIndex < 0 || miss.WordIndex >= expectedWords.Count)
					continue;

				var word = expectedWords[miss.WordIndex];
				foreach (var extra in extras)
				{
					if (consumed.Contains(extra))
						continue;

					var token = new SpokenToken(extra.SpokenWord, ArabicNormalizer.Normalize(extra.SpokenWord));
					var kind = ClassifyWord(word, token);
					if (kind is not (MatchKind.Exact or MatchKind.Soft))
						continue;

					miss.Status = WordStatus.Correct;
					miss.SpokenWord = extra.SpokenWord;
					miss.Notes = BuildNotes(ImlaeiOf(word), extra.SpokenWord, kind == MatchKind.Soft);
					consumed.Add(extra);
					break;
				}
			}

			if (consumed.Count > 0)
				evals.RemoveAll(consumed.Contains);
		}

		private static List<WordEvaluation> CollapseEvaluations(List<WordEvaluation> evaluations)
		{
			if (evaluations.Count <= 1)
				return evaluations;

			var extrasBeyond = evaluations
				.Where(e => e.Status == WordStatus.Extra
				            && string.IsNullOrEmpty(e.ExpectedWord))
				.ToList();

			var collapsed = evaluations
				.Where(e => !(e.Status == WordStatus.Extra && string.IsNullOrEmpty(e.ExpectedWord)))
				.GroupBy(e => e.WordIndex)
				.SelectMany(g =>
				{
					var list = g.ToList();
					var extras = list.Where(e => e.Status == WordStatus.Extra);
					var lastNonExtra = list.LastOrDefault(e => e.Status != WordStatus.Extra);
					var rows = extras.ToList();
					if (lastNonExtra is not null)
						rows.Add(lastNonExtra);
					else if (rows.Count == 0)
						rows.Add(list.Last());
					return rows;
				})
				.ToList();

			collapsed.AddRange(extrasBeyond);
			return collapsed
				.OrderBy(e => e.WordIndex)
				.ThenBy(e => e.Status == WordStatus.Extra ? 0 : 1)
				.ToList();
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

		private static string JoinSpoken(IReadOnlyList<SpokenToken> spoken, int from, int count)
		{
			if (count <= 1)
				return spoken[from].Raw;

			return string.Join(" ", spoken.Skip(from).Take(count).Select(t => t.Raw));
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

		private static List<EvaluationNote> BuildNotes(string expected, string spoken, bool softMatch)
		{
			var notes = new List<EvaluationNote>();
			if (softMatch)
				notes.Add(Pronunciation("Minor form difference"));

			if (ArabicNormalizer.HasTashkeel(spoken)
			    && ArabicNormalizer.HasTashkeel(expected)
			    && ArabicNormalizer.LettersMatch(expected, spoken)
			    && !string.Equals(
				    ArabicNormalizer.SignificantHarakatSignature(expected),
				    ArabicNormalizer.SignificantHarakatSignature(spoken),
				    StringComparison.Ordinal))
			{
				notes.Add(Pronunciation("Different harakah"));
			}

			return notes;
		}

		private static WordEvaluation MakeExtra(
			IReadOnlyList<SessionWord> expectedWords,
			int ei,
			string spoken,
			bool beyondEnd)
		{
			var index = 0;
			var expected = "";
			if (expectedWords.Count > 0)
			{
				var src = ei >= expectedWords.Count ? expectedWords[^1] : expectedWords[Math.Max(0, ei)];
				index = src.GlobalIndex;
				expected = beyondEnd ? "" : (src.Text ?? "");
			}

			return MakeEval(
				index,
				expected,
				spoken,
				WordStatus.Extra,
				[Pronunciation(beyondEnd
					? "Extra word beyond expected text."
					: "Extra word.")]);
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

		private enum MatchKind : byte { None, Exact, Soft }

		private enum OpKind : byte { Match, Substitute, Insert, Delete }

		private readonly record struct SpokenToken(string Raw, string Norm);

		private readonly record struct ExpectedUnit(
			int ExpectedIndex,
			string Imlaei,
			string Norm,
			IReadOnlyList<string> Subs,
			bool IsMuqattaat = false);

		private readonly record struct Op(
			OpKind Kind,
			int UnitIndex,
			int SpokenIndex,
			int SpokenCount,
			MatchKind Match);

		private sealed class AlignmentPath
		{
			public AlignmentPath(List<Op> ops) => Ops = ops;

			public List<Op> Ops { get; }
			public int NewCursor { get; set; }
		}
	}
}
