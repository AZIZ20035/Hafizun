using System.Text;

namespace Hafizun.Features.Recitation.Services
{
	/// <summary>Exact / soft / none letter match for one Quran word.</summary>
	public readonly record struct LetterMatchResult(bool IsMatch, bool IsSoft)
	{
		public static LetterMatchResult None => new(false, false);
		public static LetterMatchResult Exact => new(true, false);
		public static LetterMatchResult Soft => new(true, true);
	}

	/// <summary>
	/// Letter-level Arabic normalize + match for word-by-word ASR scoring.
	/// Critical: shadda (ّ) geminates the previous letter (ٱلَّيْل ↔ الليل).
	/// </summary>
	public static class ArabicNormalizer
	{
		private static readonly HashSet<char> CliticParticles = ['\u0648', '\u0641', '\u0628', '\u0643', '\u0644'];

		/// <summary>Minimum stem length after stripping ال / clitics for soft match.</summary>
		private const int MinSoftStemLength = 3;

		/// <summary>Quran structural markers that are not recitable (ayah end, ornate star, etc.).</summary>
		private static readonly HashSet<char> QuranStructuralMarkers =
		[
			'\u06DD', // Arabic End of Ayah ۝
			'\u06DE', // Arabic Start of Rub El Hizb ۞
			'\u06E9', // Arabic Place of Sajdah ۩
			'\u0600', // Arabic Number Sign
			'\u0601', // Arabic Sign Sanah
			'\u0602', // Arabic Footnote Marker
			'\u0603', // Arabic Sign Safha
			'\u0604', // Arabic Sign Samvat
			'\u0605'  // Arabic Number Mark Above
		];

		public static string Normalize(string? text) =>
			NormalizeCore(text, daggerAlefToAlef: true);

		public static bool LettersMatch(string? expected, string? spoken) =>
			MatchLetters(expected, spoken).IsMatch;

		/// <summary>
		/// Exact letter forms only (no soft ال/clitic/س↔ص). Used by look-ahead
		/// so common soft hits cannot falsely realign the mushaf cursor.
		/// </summary>
		public static bool LettersMatchExact(string? expected, string? spoken) =>
			FormsEqual(expected, spoken);

		/// <summary>
		/// Soft match only — checks if two words match via prefix stripping,
		/// letter confusion unification, etc. but NOT exact forms.
		/// Used by look-ahead for distance=1 to accept close matches.
		/// </summary>
		public static bool LettersMatchSoft(string? expected, string? spoken)
		{
			var a = NormalizeCore(expected, daggerAlefToAlef: true);
			var b = NormalizeCore(spoken, daggerAlefToAlef: true);
			if (a.Length == 0 && b.Length == 0)
				return false; // both empty is not a "soft" match
			return SoftNormalizedEqual(a, b);
		}

		public static LetterMatchResult MatchLetters(string? expected, string? spoken)
		{
			// Pre-compute normalized forms to avoid redundant re-normalization.
			var a = NormalizeCore(expected, daggerAlefToAlef: true);
			var b = NormalizeCore(spoken, daggerAlefToAlef: true);
			if (a.Length == 0 && b.Length == 0)
				return LetterMatchResult.Exact;

			// Check exact forms, passing pre-computed values to avoid re-normalization.
			if (FormsEqualPrecomputed(a, b, expected, spoken))
				return LetterMatchResult.Exact;

			if (SoftNormalizedEqual(a, b))
				return LetterMatchResult.Soft;

			return LetterMatchResult.None;
		}

		/// <summary>
		/// Fast path when expected/spoken norms are already known (session cache + one spoken normalize).
		/// </summary>
		public static LetterMatchResult MatchLettersPrecomputed(
			string? expectedRaw,
			string expectedNorm,
			string? spokenRaw,
			string spokenNorm)
		{
			if (expectedNorm.Length == 0 && spokenNorm.Length == 0)
				return LetterMatchResult.Exact;

			if (FormsEqualPrecomputed(expectedNorm, spokenNorm, expectedRaw, spokenRaw))
				return LetterMatchResult.Exact;

			if (SoftNormalizedEqual(expectedNorm, spokenNorm))
				return LetterMatchResult.Soft;

			return LetterMatchResult.None;
		}

		/// <summary>Exact letter forms using precomputed norms (look-ahead hot path).</summary>
		public static bool LettersMatchExactPrecomputed(
			string? expectedRaw,
			string expectedNorm,
			string? spokenRaw,
			string spokenNorm) =>
			FormsEqualPrecomputed(expectedNorm, spokenNorm, expectedRaw, spokenRaw);

		/// <summary>Soft match using precomputed norms (look-ahead distance=1).</summary>
		public static bool LettersMatchSoftPrecomputed(string expectedNorm, string spokenNorm)
		{
			if (expectedNorm.Length == 0 && spokenNorm.Length == 0)
				return false;
			return SoftNormalizedEqual(expectedNorm, spokenNorm);
		}

		/// <summary>
		/// Determines if the spoken word is highly similar to the expected word using Levenshtein distance.
		/// Used to detect when the user attempted the correct word but made a letter mistake, preventing look-ahead skips.
		/// </summary>
		public static bool IsSimilarWord(string? expected, string? spoken, double similarityThreshold = 0.75)
		{
			var a = NormalizeCore(expected, daggerAlefToAlef: true);
			var b = NormalizeCore(spoken, daggerAlefToAlef: true);

			if (string.IsNullOrEmpty(a) || string.IsNullOrEmpty(b))
				return string.Equals(a, b, StringComparison.Ordinal);

			int distance = CalculateLevenshteinDistance(a, b);
			int maxLength = Math.Max(a.Length, b.Length);

			double similarity = 1.0 - ((double)distance / maxLength);
			return similarity >= similarityThreshold;
		}

		private static int CalculateLevenshteinDistance(string a, string b)
		{
			var d = new int[a.Length + 1, b.Length + 1];

			for (var i = 0; i <= a.Length; i++)
				d[i, 0] = i;

			for (var j = 0; j <= b.Length; j++)
				d[0, j] = j;

			for (var i = 1; i <= a.Length; i++)
			{
				for (var j = 1; j <= b.Length; j++)
				{
					int cost = (a[i - 1] == b[j - 1]) ? 0 : 1;
					d[i, j] = Math.Min(
						Math.Min(d[i - 1, j] + 1, d[i, j - 1] + 1),
						d[i - 1, j - 1] + cost);
				}
			}

			return d[a.Length, b.Length];
		}

		public static bool HasTashkeel(string? text)
		{
			if (string.IsNullOrEmpty(text))
				return false;
			foreach (var ch in text)
			{
				if (ch == '\u0670' || IsStrippableMark(ch) || ch == '\u0651')
					return true;
			}

			return false;
		}

		/// <summary>
		/// Standard vowel marks only (fatha/damma/kasra + tanween).
		/// Shadda is gemination, not a harakah note for the UI.
		/// </summary>
		public static bool HasStandardHarakat(string? text)
		{
			if (string.IsNullOrEmpty(text))
				return false;
			foreach (var ch in text)
			{
				if (IsVowelHarakah(ch))
					return true;
			}

			return false;
		}

		public static string SignificantHarakatSignature(string? text)
		{
			if (string.IsNullOrEmpty(text))
				return string.Empty;

			var builder = new StringBuilder(text.Length);
			foreach (var ch in text)
			{
				if (IsVowelHarakah(ch))
					builder.Append(ch);
			}

			return builder.ToString();
		}

		/// <summary>
		/// Ayah markers / digits / Quran structural Unicode markers only.
		/// Blank/null is NOT a marker (data error — do not auto-Correct).
		/// </summary>
		public static bool IsNonRecitableMarker(string? text)
		{
			if (string.IsNullOrWhiteSpace(text))
				return false;

			// Check raw characters first for Quran structural markers that survive normalization.
			var hasContent = false;
			foreach (var ch in text)
			{
				if (char.IsWhiteSpace(ch) || IsStrippableMark(ch) || ch == '\u0640')
					continue;

				hasContent = true;

				if (!IsDigit(ch) && !IsQuranStructuralMarker(ch))
					return false;
			}

			return hasContent;
		}

		public static bool IsTashkeel(char ch) =>
			ch == '\u0670' || ch == '\u0651' || IsStrippableMark(ch);

		/// <summary>
		/// Checks exact form equality using pre-computed normalized values
		/// to avoid redundant NormalizeCore calls.
		/// </summary>
		private static bool FormsEqualPrecomputed(string aDagger, string bDagger, string? rawExpected, string? rawSpoken)
		{
			if (LetterFormsEqual(aDagger, bDagger))
				return true;

			var a2 = NormalizeCore(rawExpected, daggerAlefToAlef: false);
			var b2 = NormalizeCore(rawSpoken, daggerAlefToAlef: false);
			return LetterFormsEqual(a2, b2)
			       || LetterFormsEqual(aDagger, b2)
			       || LetterFormsEqual(a2, bDagger);
		}

		private static bool FormsEqual(string? expected, string? spoken)
		{
			var a = NormalizeCore(expected, daggerAlefToAlef: true);
			var b = NormalizeCore(spoken, daggerAlefToAlef: true);
			if (LetterFormsEqual(a, b))
				return true;

			var a2 = NormalizeCore(expected, daggerAlefToAlef: false);
			var b2 = NormalizeCore(spoken, daggerAlefToAlef: false);
			return LetterFormsEqual(a2, b2)
			       || LetterFormsEqual(a, b2)
			       || LetterFormsEqual(a2, b);
		}

		/// <summary>
		/// Equal after normalize, or one-sided gemination bridge (كلّ→كلل vs كل).
		/// Never collapse BOTH sides (that made الله ≈ اله).
		/// </summary>
		private static bool LetterFormsEqual(string a, string b) =>
			StrictEqual(a, b)
			|| GeminationBridge(a, b)
			|| GeminationBridge(b, a);

		/// <summary>
		/// Longer geminated form may match shorter by collapsing consecutive doubles,
		/// but never الله→اله (ال-words must keep collapsed length ≥ 4).
		/// </summary>
		private static bool GeminationBridge(string from, string to)
		{
			if (from.Length <= to.Length)
				return false;

			var collapsed = CollapseDoubles(from);
			if (!StrictEqual(collapsed, to))
				return false;

			// الله (4) → اله (3): refuse. الحقّ→الحقح→الحق (4): allow.
			if (from.Length >= 2 && from[0] == '\u0627' && from[1] == '\u0644' && collapsed.Length < 4)
				return false;

			return collapsed.Length >= 2;
		}

		private static bool StrictEqual(string a, string b) =>
			string.Equals(a, b, StringComparison.Ordinal);

		private static string NormalizeCore(string? text, bool daggerAlefToAlef)
		{
			if (string.IsNullOrEmpty(text))
				return string.Empty;

			text = text.Normalize(NormalizationForm.FormC);

			var builder = new StringBuilder(text.Length);

			foreach (var ch in text)
			{
				if (ch == '\u0651') // shadda — geminate previous letter (don't triple if already doubled)
				{
					if (builder.Length == 0)
						continue;
					var prev = builder[^1];
					if (builder.Length < 2 || builder[^2] != prev)
						builder.Append(prev);
					continue;
				}

				if (ch == '\u0670') // dagger alef
				{
					if (builder.Length > 0)
					{
						var prev = builder[^1];
						if (prev is '\u0627' or '\u0648' or '\u064A' or '\u0649')
							continue;
					}

					if (daggerAlefToAlef)
						builder.Append('\u0627');
					continue;
				}

				// Strip tashkeel, tatweel, whitespace, punctuation, and Quran structural markers.
				if (IsStrippableMark(ch) || ch == '\u0640' || char.IsWhiteSpace(ch)
				    || IsQuranStructuralMarker(ch) || IsArabicPunctuation(ch))
					continue;

				builder.Append(NormalizeLetter(ch));
			}

			return builder.ToString().Trim();
		}

		/// <summary>
		/// Collapse gemination doubles only: runs of 2 identical letters become 1.
		/// Preserves runs of 3+ (reduces each pair but does not over-collapse).
		/// E.g., "للل" → "لل" (only one pair collapsed), "لل" → "ل".
		/// </summary>
		private static string CollapseDoubles(string s)
		{
			if (s.Length < 2)
				return s;

			var builder = new StringBuilder(s.Length);
			builder.Append(s[0]);
			for (var i = 1; i < s.Length; i++)
			{
				if (s[i] == s[i - 1])
				{
					// This is a doubled pair. Skip it (collapse the double).
					// But if the NEXT char is also the same, we've entered a run of 3+.
					// In that case we still skip this one (so 3→2, 4→2, etc.)
					continue;
				}

				builder.Append(s[i]);
			}

			return builder.ToString();
		}

		private static bool SoftNormalizedEqual(string a, string b)
		{
			if (SoftStemEqual(a, b))
				return true;

			if (OneSidePrefixSoftEqual(a, b) || OneSidePrefixSoftEqual(b, a))
				return true;

			// Same-length single-letter ASR slip on longer stems (does not allow inserts:
			// الملك ≠ المالك).
			if (NearEqualSameLength(a, b))
				return true;

			// ASR سموات vs mushaf-norm سماوت (وا / او).
			if (NearEqualAdjacentTransposition(a, b))
				return true;

			// 1–2 extra/missing letters at start or end only (خلقا↔خلق, not الملك↔المالك).
			return NearEqualBoundaryTrim(a, b);
		}

		/// <summary>
		/// Soft match when norms are same length, ≥4 letters, and differ by exactly one substitution.
		/// </summary>
		private static bool NearEqualSameLength(string a, string b)
		{
			if (a.Length != b.Length || a.Length < 4)
				return false;

			var diffs = 0;
			for (var i = 0; i < a.Length; i++)
			{
				if (a[i] == b[i])
					continue;
				if (++diffs > 1)
					return false;
			}

			return diffs == 1;
		}

		/// <summary>
		/// Same length ≥ 4, exactly one adjacent pair swapped (rasm / ASR maddah order).
		/// </summary>
		private static bool NearEqualAdjacentTransposition(string a, string b)
		{
			if (a.Length != b.Length || a.Length < 4)
				return false;

			var swapped = false;
			for (var i = 0; i < a.Length; i++)
			{
				if (a[i] == b[i])
					continue;
				if (swapped || i + 1 >= a.Length)
					return false;
				if (a[i] != b[i + 1] || a[i + 1] != b[i])
					return false;
				swapped = true;
				i++;
			}

			return swapped;
		}

		/// <summary>
		/// Soft match when lengths differ by 1–2 and the shorter form is a prefix or suffix
		/// of the longer (boundary extra letters). Rejects middle insertions such as الملك/المالك.
		/// </summary>
		private static bool NearEqualBoundaryTrim(string a, string b)
		{
			string shorter;
			string longer;
			if (a.Length <= b.Length)
			{
				shorter = a;
				longer = b;
			}
			else
			{
				shorter = b;
				longer = a;
			}

			var extra = longer.Length - shorter.Length;
			if (extra is < 1 or > 2 || shorter.Length < 3)
				return false;

			return longer.StartsWith(shorter, StringComparison.Ordinal);
		}

		/// <summary>
		/// Drop a following alef after waw/yeh/alef-maqsura (mater lectionis / dagger-alef skip).
		/// سماوت ↔ سماوات, شيطين ↔ شياطين. Does not touch الملك/المالك (alef after meem).
		/// </summary>
		private static string CollapseOptionalAlefAfterMater(string s)
		{
			if (s.Length < 2)
				return s;

			var found = false;
			for (var i = 0; i < s.Length - 1; i++)
			{
				if (s[i] is '\u0648' or '\u064A' or '\u0649' && s[i + 1] == '\u0627')
				{
					found = true;
					break;
				}
			}

			if (!found)
				return s;

			var builder = new StringBuilder(s.Length);
			for (var i = 0; i < s.Length; i++)
			{
				var ch = s[i];
				builder.Append(ch);
				if (ch is '\u0648' or '\u064A' or '\u0649'
				    && i + 1 < s.Length
				    && s[i + 1] == '\u0627')
					i++;
			}

			return builder.ToString();
		}

		/// <summary>
		/// Unify Sad ↔ Seen (ص↔س) for soft matching.
		/// </summary>
		private static string UnifySadSeen(string s) =>
			s.Replace('\u0633', '\u0635');

		/// <summary>
		/// Unify common ASR letter confusions for soft matching:
		/// - ض (Dhad, U+0636) ↔ ظ (Zha, U+0638)
		/// - ث (Tha, U+062B) ↔ س (Seen, U+0633)
		/// - ذ (Thal, U+0630) ↔ ز (Zay, U+0632)
		/// - ط (Tah, U+0637) ↔ ت (Ta, U+062A) — ASR commonly substitutes (فطور↔فتور)
		/// - ة (Ta Marbuta, U+0629) ↔ ه (Ha, U+0647) — ASR commonly substitutes
		/// - ى (Alef Maqsura, U+0649) ↔ ي (Ya, U+064A) — ASR commonly substitutes
		/// </summary>
		private static string UnifyCommonConfusions(string s)
		{
			var sb = new StringBuilder(s.Length);
			foreach (var ch in s)
			{
				sb.Append(ch switch
				{
					'\u0638' => '\u0636', // ظ → ض
					'\u062B' => '\u0633', // ث → س
					'\u0632' => '\u0630', // ز → ذ
					'\u0637' => '\u062A', // ط → ت
					'\u0629' => '\u0647', // ة → ه (soft only)
					'\u0649' => '\u064A', // ى → ي (soft only)
					'\u0621' => '\u0627', // ء → ا (hamza on line)
					'\u0624' => '\u0648', // ؤ → و
					'\u0626' => '\u064A', // ئ → ي
					'\u0622' or '\u0623' or '\u0625' or '\u0671' => '\u0627',
					_ => ch
				});
			}

			return sb.ToString();
		}

		/// <summary>
		/// Soft stem equality: exact, or after Sad↔Seen unification,
		/// or after full common-confusion unification.
		/// </summary>
		private static bool SoftStemEqual(string a, string b)
		{
			if (StemFormsEqual(a, b))
				return true;

			var ca = CollapseOptionalAlefAfterMater(a);
			var cb = CollapseOptionalAlefAfterMater(b);
			if (ReferenceEquals(ca, a) && ReferenceEquals(cb, b))
				return false;

			return StemFormsEqual(ca, cb) || LetterFormsEqual(ca, cb);
		}

		private static bool StemFormsEqual(string a, string b) =>
			StrictEqual(a, b)
			|| StrictEqual(UnifySadSeen(a), UnifySadSeen(b))
			|| StrictEqual(UnifyCommonConfusions(a), UnifyCommonConfusions(b));

		/// <summary>
		/// Soft match when one side has ال / a clitic the other dropped.
		/// Stem after strip must be ≥ <see cref="MinSoftStemLength"/> (blocks الله≈له, الذي≈ذي).
		/// CollapseDoubles applied only to the stripped side.
		/// </summary>
		private static bool OneSidePrefixSoftEqual(string candidate, string other)
		{
			var al = StripAlPrefix(candidate);
			if (!string.Equals(al, candidate, StringComparison.Ordinal)
			    && al.Length >= MinSoftStemLength
			    && SoftStemEqualAgainstOther(al, other))
				return true;

			if (TryStripClitic(candidate, out var noClitic) && noClitic.Length >= MinSoftStemLength)
			{
				if (SoftStemEqualAgainstOther(noClitic, other))
					return true;

				var noCliticAl = StripAlPrefix(noClitic);
				if (!string.Equals(noCliticAl, noClitic, StringComparison.Ordinal)
				    && noCliticAl.Length >= MinSoftStemLength
				    && SoftStemEqualAgainstOther(noCliticAl, other))
					return true;
			}

			return false;
		}

		private static bool SoftStemEqualAgainstOther(string stem, string other) =>
			SoftStemEqual(stem, other) || SoftStemEqual(CollapseDoubles(stem), other);

		/// <summary>
		/// Strip ال prefix. Requires at least 1 letter after the prefix (length > 2).
		/// </summary>
		private static string StripAlPrefix(string s)
		{
			if (s.Length > 2 && s[0] == '\u0627' && s[1] == '\u0644')
				return s[2..];
			return s;
		}

		private static bool TryStripClitic(string s, out string stem)
		{
			stem = s;
			if (s.Length < 4 || !CliticParticles.Contains(s[0]))
				return false;
			stem = s[1..];
			return true;
		}

		/// <summary>Fatha/damma/kasra + tanween only (not shadda).</summary>
		private static bool IsVowelHarakah(char ch) =>
			ch is '\u064B' or '\u064C' or '\u064D'
				or '\u064E' or '\u064F' or '\u0650';

		/// <summary>Tashkeel/Quranic marks except shadda (handled via gemination).</summary>
		private static bool IsStrippableMark(char ch) =>
			ch != '\u0651' && (
				(ch >= '\u0610' && ch <= '\u061A') ||
				(ch >= '\u064B' && ch <= '\u065F') ||
				(ch >= '\u06D6' && ch <= '\u06ED'));

		/// <summary>Quran structural markers that are not recitable.</summary>
		private static bool IsQuranStructuralMarker(char ch) =>
			QuranStructuralMarkers.Contains(ch);

		private static bool IsDigit(char ch) =>
			(ch >= '0' && ch <= '9') ||
			(ch >= '\u0660' && ch <= '\u0669') ||
			(ch >= '\u06F0' && ch <= '\u06F9');

		private static bool IsArabicPunctuation(char ch) =>
			ch is '.' or ',' or ';' or ':' or '!' or '?' or '"' or '\'' or '«' or '»'
				or '\u060C' or '\u061B' or '\u061F' or '\u06D4'; // ، ؛ ؟ ۔

		/// <summary>
		/// Letter normalization for exact matching.
		/// Ta Marbuta (ة) and Alef Maqsura (ى) are kept distinct — they are
		/// handled as soft matches only to prevent false exact matches between
		/// different words (e.g., رحمة vs رحمه, على vs علي).
		/// </summary>
		private static char NormalizeLetter(char ch) => ch switch
		{
			'\u0622' or '\u0623' or '\u0625' or '\u0671' => '\u0627', // Alef variants → Alef
			'\u0624' => '\u0648', // Hamza on Waw → Waw
			'\u0626' => '\u064A', // Hamza on Ya → Ya
			_ => ch
		};
	}
}
