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
	/// Critical: shadda (ّ) geminates the previous letter (ٱلَّيْل ↔ الليل).
	/// </summary>
	public static class ArabicNormalizer
	{
		private static readonly HashSet<char> CliticParticles = ['\u0648', '\u0641', '\u0628', '\u0643', '\u0644'];

		/// <summary>Minimum stem length after stripping ال / clitics for soft match.</summary>
		private const int MinSoftStemLength = 3;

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

		public static LetterMatchResult MatchLetters(string? expected, string? spoken)
		{
			var a = NormalizeCore(expected, daggerAlefToAlef: true);
			var b = NormalizeCore(spoken, daggerAlefToAlef: true);
			if (a.Length == 0 && b.Length == 0)
				return LetterMatchResult.Exact;

			if (FormsEqual(expected, spoken))
				return LetterMatchResult.Exact;

			if (SoftNormalizedEqual(a, b))
				return LetterMatchResult.Soft;

			return LetterMatchResult.None;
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
		/// Ayah markers / digits only. Blank/null is NOT a marker (data error — do not auto-Correct).
		/// </summary>
		public static bool IsNonRecitableMarker(string? text)
		{
			if (string.IsNullOrWhiteSpace(text))
				return false;

			var normalized = Normalize(text);
			if (normalized.Length == 0)
				return false;

			foreach (var ch in normalized)
			{
				if (!IsDigit(ch))
					return false;
			}

			return true;
		}

		public static bool IsTashkeel(char ch) =>
			ch == '\u0670' || ch == '\u0651' || IsStrippableMark(ch);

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

				if (IsStrippableMark(ch) || ch == '\u0640' || char.IsWhiteSpace(ch))
					continue;

				builder.Append(NormalizeLetter(ch));
			}

			return builder.ToString().Trim();
		}

		private static string CollapseDoubles(string s)
		{
			if (s.Length < 2)
				return s;

			var builder = new StringBuilder(s.Length);
			builder.Append(s[0]);
			for (var i = 1; i < s.Length; i++)
			{
				if (s[i] != s[i - 1])
					builder.Append(s[i]);
			}

			return builder.ToString();
		}

		private static bool SoftNormalizedEqual(string a, string b)
		{
			if (SoftStemEqual(a, b))
				return true;

			return OneSidePrefixSoftEqual(a, b) || OneSidePrefixSoftEqual(b, a);
		}

		private static string UnifySadSeen(string s) =>
			s.Replace('\u0633', '\u0635');

		private static bool SoftStemEqual(string a, string b) =>
			StrictEqual(a, b) || StrictEqual(UnifySadSeen(a), UnifySadSeen(b));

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

		private static string StripAlPrefix(string s)
		{
			if (s.Length >= 4 && s[0] == '\u0627' && s[1] == '\u0644')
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

		private static bool IsDigit(char ch) =>
			(ch >= '0' && ch <= '9') ||
			(ch >= '\u0660' && ch <= '\u0669') ||
			(ch >= '\u06F0' && ch <= '\u06F9');

		private static char NormalizeLetter(char ch) => ch switch
		{
			'\u0622' or '\u0623' or '\u0625' or '\u0671' => '\u0627',
			'\u0624' => '\u0648',
			'\u0626' => '\u064A',
			'\u0629' => '\u0647',
			'\u0649' => '\u064A',
			_ => ch
		};
	}
}
