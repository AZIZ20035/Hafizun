using System.Text;

namespace Hafizun.Features.Recitation.Services
{
	/// <summary>
	/// Normalizes Arabic text for letter-level comparison (strips tashkeel, unifies letter variants).
	/// </summary>
	public static class ArabicNormalizer
	{
		public static string Normalize(string? text) =>
			Normalize(text, daggerAlefToAlef: true);

		/// <summary>
		/// Letter-level equality tolerant to Quranic dagger-alef orthography
		/// (عَٰلَمِينَ ↔ عالمين, الرَّحۡمَٰنِ ↔ الرحمن without alef).
		/// </summary>
		public static bool LettersMatch(string? expected, string? spoken)
		{
			var a = Normalize(expected, daggerAlefToAlef: true);
			var b = Normalize(spoken, daggerAlefToAlef: true);
			if (string.Equals(a, b, StringComparison.Ordinal))
				return true;

			var aStrip = Normalize(expected, daggerAlefToAlef: false);
			var bStrip = Normalize(spoken, daggerAlefToAlef: false);
			return string.Equals(aStrip, bStrip, StringComparison.Ordinal)
			       || string.Equals(a, bStrip, StringComparison.Ordinal)
			       || string.Equals(aStrip, b, StringComparison.Ordinal);
		}

		public static string Normalize(string? text, bool daggerAlefToAlef)
		{
			if (string.IsNullOrEmpty(text))
				return string.Empty;

			var builder = new StringBuilder(text.Length);

			foreach (var ch in text)
			{
				if (ch == '\u0670') // dagger alef ٰ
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

				if (ShouldStrip(ch))
					continue;

				builder.Append(NormalizeLetter(ch));
			}

			return builder.ToString().Trim();
		}

		public static bool HasTashkeel(string? text)
		{
			if (string.IsNullOrEmpty(text))
				return false;

			foreach (var ch in text)
			{
				if (IsTashkeelOrQuranicMark(ch) || ch == '\u0670')
					return true;
			}

			return false;
		}

		public static bool HasStandardHarakat(string? text)
		{
			if (string.IsNullOrEmpty(text))
				return false;

			foreach (var ch in text)
			{
				if (IsSignificantHarakah(ch))
					return true;
			}

			return false;
		}

		/// <summary>
		/// Signature of meaningful vowels/shadda only (ignores sukun + Quranic annotation marks).
		/// Used to avoid noisy "Different harakah" notes from ۡ vs ْ / ٱ vs ا script differences.
		/// </summary>
		public static string SignificantHarakatSignature(string? text)
		{
			if (string.IsNullOrEmpty(text))
				return string.Empty;

			var builder = new StringBuilder(text.Length);
			foreach (var ch in text)
			{
				if (IsSignificantHarakah(ch))
					builder.Append(ch);
			}

			return builder.ToString();
		}

		/// <summary>
		/// Ayah end markers / digit-only tokens (e.g. "١", "2") that the user never speaks.
		/// </summary>
		public static bool IsNonRecitableMarker(string? text)
		{
			if (string.IsNullOrWhiteSpace(text))
				return true;

			var normalized = Normalize(text);
			if (normalized.Length == 0)
				return true;

			foreach (var ch in normalized)
			{
				if (!IsDigit(ch))
					return false;
			}

			return true;
		}

		public static bool IsTashkeel(char ch) => IsTashkeelOrQuranicMark(ch) || ch == '\u0670';

		/// <summary>Fatha/damma/kasra/tanween/shadda — not sukun or Quranic marks.</summary>
		private static bool IsSignificantHarakah(char ch) =>
			ch is '\u064B' or '\u064C' or '\u064D' // tanween
				or '\u064E' or '\u064F' or '\u0650' // fatha damma kasra
				or '\u0651'; // shadda

		private static bool ShouldStrip(char ch) =>
			IsTashkeelOrQuranicMark(ch) ||
			ch == '\u0640' || // tatweel
			char.IsWhiteSpace(ch);

		private static bool IsTashkeelOrQuranicMark(char ch) =>
			(ch >= '\u0610' && ch <= '\u061A') ||
			(ch >= '\u064B' && ch <= '\u065F') ||
			(ch >= '\u06D6' && ch <= '\u06ED'); // Quranic annotation marks (e.g. ۡ)

		private static bool IsDigit(char ch) =>
			(ch >= '0' && ch <= '9') ||
			(ch >= '\u0660' && ch <= '\u0669') || // Eastern Arabic ٠-٩
			(ch >= '\u06F0' && ch <= '\u06F9'); // Extended Persian/Urdu digits

		private static char NormalizeLetter(char ch) => ch switch
		{
			'\u0622' or // آ
			'\u0623' or // أ
			'\u0625' or // إ
			'\u0671' => // ٱ
				'\u0627', // ا
			'\u0629' => '\u0647', // ة -> ه
			'\u0649' => '\u064A', // ى -> ي
			_ => ch
		};
	}
}
