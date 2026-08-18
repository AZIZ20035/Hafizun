using System.Collections.Concurrent;
using Hafizun.Features.FreeRecitation.Models;

namespace Hafizun.Features.Recitation.Services
{
	/// <summary>
	/// Surahs whose ayah 1 opens with disconnected letters (حروف مقطعة).
	/// Reciters say letter names (ألف لام ميم); ASR may emit the mushaf token, names,
	/// concatenations, or garbled forms like <c>اللام</c> for <c>الٓمٓ</c>.
	/// </summary>
	internal static class MuqattaatRegistry
	{
		private static readonly HashSet<int> MuqattaatSurahs =
		[
			2, 3, 7, 10, 11, 12, 13, 14, 15, 19, 20, 26, 27, 28, 29, 30, 31, 32, 36, 38,
			40, 41, 42, 43, 44, 45, 46, 50, 68
		];

		private static readonly Dictionary<int, string[]> SurahAyahOneForms = new()
		{
			[2] = ["الم"],
			[3] = ["الم"],
			[7] = ["المص"],
			[10] = ["الر"],
			[11] = ["الر"],
			[12] = ["الر"],
			[13] = ["المر"],
			[14] = ["الر"],
			[15] = ["الر"],
			[19] = ["كهيعص"],
			[20] = ["طه"],
			[26] = ["طسم"],
			[27] = ["طس"],
			[28] = ["طسم"],
			[29] = ["الم"],
			[30] = ["الم"],
			[31] = ["الم"],
			[32] = ["الم"],
			[36] = ["يس"],
			[38] = ["ص"],
			[40] = ["حم"],
			[41] = ["حم"],
			[42] = ["حم", "عسق"],
			[43] = ["حم"],
			[44] = ["حم"],
			[45] = ["حم"],
			[46] = ["حم"],
			[50] = ["ق"],
			[68] = ["ن"]
		};

		private static readonly Dictionary<char, string[]> LetterNames = new()
		{
			['ا'] = ["ألف", "الف"],
			['ل'] = ["لام"],
			['م'] = ["ميم"],
			['ر'] = ["را", "راء"],
			['ص'] = ["صاد"],
			['ك'] = ["كاف"],
			['ه'] = ["ها", "هاء"],
			['ي'] = ["يا", "ياء"],
			['ع'] = ["عين"],
			['ط'] = ["طا", "طاء"],
			['س'] = ["سين"],
			['ح'] = ["حا", "حاء"],
			['ق'] = ["قاف"],
			['ن'] = ["نون"]
		};

		private static readonly ConcurrentDictionary<string, HashSet<string>> AliasCache = new(StringComparer.Ordinal);

		public static bool IsMuqattaatSurah(int surahNumber) =>
			MuqattaatSurahs.Contains(surahNumber);

		public static bool IsMuqattaatWord(IReadOnlyList<SessionWord> words, int index) =>
			TryGetWrittenForm(words, index, out _);

		public static bool TryGetMuqattaatAtCursor(
			IReadOnlyList<SessionWord> words,
			int cursor,
			out SessionWord muqattaat,
			out SessionWord? nextRecitable)
		{
			muqattaat = null!;
			nextRecitable = null;

			if (!TryGetWrittenForm(words, cursor, out _))
				return false;

			muqattaat = words[cursor];
			nextRecitable = FindNextRecitable(words, cursor + 1);
			return true;
		}

		public static SessionWord? FindNextRecitable(IReadOnlyList<SessionWord> words, int fromIndex)
		{
			for (var i = fromIndex; i < words.Count; i++)
			{
				if (!IsMarker(words[i]))
					return words[i];
			}

			return null;
		}

		public static bool SpokenMatches(string writtenNorm, string spokenNorm)
		{
			if (string.IsNullOrEmpty(writtenNorm) || string.IsNullOrEmpty(spokenNorm))
				return false;

			return GetAliases(writtenNorm).Contains(spokenNorm);
		}

		public static bool TryConsumeSpoken(
			string writtenNorm,
			IReadOnlyList<string> tokens,
			int start,
			out int consumed)
		{
			consumed = 0;
			if (start < 0 || start >= tokens.Count)
				return false;

			var aliases = GetAliases(writtenNorm);
			var max = Math.Min(8, tokens.Count - start);
			for (var n = max; n >= 1; n--)
			{
				var joined = JoinNormalized(tokens, start, n);
				if (joined.Length > 0 && aliases.Contains(joined))
				{
					consumed = n;
					return true;
				}
			}

			return false;
		}

		public static IReadOnlyList<string>? PrimaryLetterNames(string writtenNorm)
		{
			var names = new List<string>();
			foreach (var ch in writtenNorm)
			{
				if (!LetterNames.TryGetValue(ch, out var variants) || variants.Length == 0)
					continue;
				names.Add(variants[0]);
			}

			return names.Count > 1 ? names : null;
		}

		private static bool TryGetWrittenForm(
			IReadOnlyList<SessionWord> words,
			int cursor,
			out string writtenNorm)
		{
			writtenNorm = string.Empty;
			if (cursor < 0 || cursor >= words.Count)
				return false;

			var word = words[cursor];
			if (word.AyahNumber != 1 || !IsMuqattaatSurah(word.SurahNumber) || IsMarker(word))
				return false;

			if (!TryGetAyahOneFormIndex(words, cursor, out var formIndex))
				return false;

			if (!SurahAyahOneForms.TryGetValue(word.SurahNumber, out var forms)
			    || formIndex >= forms.Length)
				return false;

			var expectedNorm = forms[formIndex];
			var wordNorm = NormalizeWord(word);
			if (!FormsMatch(expectedNorm, word.ImlaeiText, wordNorm))
				return false;

			writtenNorm = expectedNorm;
			return true;
		}

		private static HashSet<string> GetAliases(string writtenNorm) =>
			AliasCache.GetOrAdd(writtenNorm, BuildAliases);

		private static HashSet<string> BuildAliases(string written)
		{
			var set = new HashSet<string>(StringComparer.Ordinal);
			AddNorm(set, written);

			if (written.Length >= 2)
			{
				AddNorm(set, written.Insert(1, "ا"));
				AddNorm(set, written.Insert(2, "ا"));
			}

			var letters = written.Where(LetterNames.ContainsKey).ToArray();
			if (letters.Length == 0)
				return set;

			var variantLists = letters.Select(ch => LetterNames[ch]).ToArray();
			foreach (var combo in Cartesian(variantLists))
			{
				var joined = string.Concat(combo);
				AddNorm(set, joined);
				AddNorm(set, "ال" + joined);

				foreach (var name in combo)
				{
					AddNorm(set, "ال" + name);
					if (letters.Length == 1)
						AddNorm(set, name);
				}

				if (combo.Length >= 2)
				{
					AddNorm(set, string.Concat(combo[0], combo[1]));
					AddNorm(set, "ال" + combo[1]);
					AddNorm(set, string.Concat(combo[0], combo[1], combo.Length > 2 ? combo[2] : ""));
				}

				if (combo.Length >= 3)
					AddNorm(set, string.Concat(combo[1], combo[2]));
			}

			return set;
		}

		private static IEnumerable<string[]> Cartesian(string[][] lists)
		{
			IEnumerable<string[]> Recurse(int index)
			{
				if (index == lists.Length)
				{
					yield return [];
					yield break;
				}

				foreach (var item in lists[index])
				{
					foreach (var rest in Recurse(index + 1))
					{
						var row = new string[rest.Length + 1];
						row[0] = item;
						Array.Copy(rest, 0, row, 1, rest.Length);
						yield return row;
					}
				}
			}

			return Recurse(0);
		}

		private static void AddNorm(HashSet<string> set, string value)
		{
			if (string.IsNullOrWhiteSpace(value))
				return;

			var norm = ArabicNormalizer.Normalize(value);
			if (norm.Length > 0)
				set.Add(norm);
		}

		private static string JoinNormalized(IReadOnlyList<string> tokens, int start, int count)
		{
			var parts = new string[count];
			for (var i = 0; i < count; i++)
				parts[i] = ArabicNormalizer.Normalize(tokens[start + i]);
			return string.Concat(parts);
		}

		private static bool TryGetAyahOneFormIndex(
			IReadOnlyList<SessionWord> words,
			int cursor,
			out int formIndex)
		{
			formIndex = 0;
			var surah = words[cursor].SurahNumber;

			for (var i = 0; i < cursor; i++)
			{
				var w = words[i];
				if (w.SurahNumber != surah || w.AyahNumber != 1 || IsMarker(w))
					continue;

				formIndex++;
			}

			return true;
		}

		private static bool FormsMatch(string expectedNorm, string imlaei, string wordNorm)
		{
			if (string.Equals(expectedNorm, wordNorm, StringComparison.Ordinal))
				return true;

			return ArabicNormalizer.MatchLettersPrecomputed(
				imlaei,
				wordNorm,
				imlaei,
				expectedNorm) != LetterMatchResult.None;
		}

		private static string NormalizeWord(SessionWord word) =>
			!string.IsNullOrWhiteSpace(word.NormalizedText)
				? word.NormalizedText
				: ArabicNormalizer.Normalize(word.ImlaeiText);

		private static bool IsMarker(SessionWord word) =>
			ArabicNormalizer.IsNonRecitableMarker(word.Text)
			|| ArabicNormalizer.IsNonRecitableMarker(word.ImlaeiText);
	}
}
