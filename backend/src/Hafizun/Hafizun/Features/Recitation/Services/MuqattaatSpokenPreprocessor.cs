using Hafizun.Features.FreeRecitation.Models;

namespace Hafizun.Features.Recitation.Services
{
	/// <summary>
	/// Splits ASR tokens where a muqatta'at was merged with the following word
	/// (e.g. <c>المذلك</c> → <c>الم</c> + <c>ذلك</c>) before alignment.
	/// </summary>
	internal static class MuqattaatSpokenPreprocessor
	{
		public static IReadOnlyList<string> Preprocess(
			IReadOnlyList<SessionWord> expectedWords,
			int alignStartIndex,
			IReadOnlyList<string> spokenTokens)
		{
			if (spokenTokens.Count == 0 || alignStartIndex < 0 || alignStartIndex >= expectedWords.Count)
				return spokenTokens;

			var tokens = spokenTokens.ToList();
			var expectedIdx = alignStartIndex;
			var spokenIdx = 0;

			while (spokenIdx < tokens.Count && expectedIdx < expectedWords.Count)
			{
				while (expectedIdx < expectedWords.Count
				       && ArabicNormalizer.IsNonRecitableMarker(expectedWords[expectedIdx].Text))
					expectedIdx++;

				if (expectedIdx >= expectedWords.Count)
					break;

				if (!MuqattaatRegistry.TryGetMuqattaatAtCursor(
					    expectedWords,
					    expectedIdx,
					    out var muqattaat,
					    out var nextRecitable))
					break;

				var writtenNorm = !string.IsNullOrWhiteSpace(muqattaat.NormalizedText)
					? muqattaat.NormalizedText
					: ArabicNormalizer.Normalize(muqattaat.ImlaeiText);

				if (MuqattaatRegistry.TryConsumeSpoken(writtenNorm, tokens, spokenIdx, out var consumed)
				    && consumed > 0)
				{
					tokens[spokenIdx] = muqattaat.ImlaeiText;
					if (consumed > 1)
						tokens.RemoveRange(spokenIdx + 1, consumed - 1);
					expectedIdx++;
					spokenIdx++;
					continue;
				}

				if (nextRecitable is null)
					break;

				if (!TrySplitMergedToken(muqattaat, nextRecitable, tokens[spokenIdx], out var prefix, out var suffix))
					break;

				tokens[spokenIdx] = prefix;
				tokens.Insert(spokenIdx + 1, suffix);
				expectedIdx++;
				spokenIdx++;
			}

			return tokens;
		}

		private static bool IsStandaloneMatch(SessionWord muqattaat, string token)
		{
			var norm = ArabicNormalizer.Normalize(token);
			var expectedNorm = !string.IsNullOrWhiteSpace(muqattaat.NormalizedText)
				? muqattaat.NormalizedText
				: ArabicNormalizer.Normalize(muqattaat.ImlaeiText);

			return ArabicNormalizer.MatchLettersPrecomputed(
				muqattaat.ImlaeiText,
				expectedNorm,
				token,
				norm) != LetterMatchResult.None
			       || MuqattaatRegistry.SpokenMatches(expectedNorm, norm);
		}

		private static bool TrySplitMergedToken(
			SessionWord muqattaat,
			SessionWord nextRecitable,
			string token,
			out string prefix,
			out string suffix)
		{
			prefix = string.Empty;
			suffix = string.Empty;

			if (string.IsNullOrWhiteSpace(token))
				return false;

			var expectedNorm = !string.IsNullOrWhiteSpace(muqattaat.NormalizedText)
				? muqattaat.NormalizedText
				: ArabicNormalizer.Normalize(muqattaat.ImlaeiText);

			for (var i = 1; i < token.Length; i++)
			{
				var candidatePrefix = token[..i];
				var candidateSuffix = token[i..];
				if (string.IsNullOrWhiteSpace(candidateSuffix))
					continue;

				if (!PrefixMatchesMuqattaat(muqattaat, expectedNorm, candidatePrefix))
				{
					if (!SuffixFullyMatchesNextWord(nextRecitable, candidateSuffix)
					    || !NormWithinOneEdit(
						    ArabicNormalizer.Normalize(candidatePrefix),
						    expectedNorm))
						continue;
				}

				if (!SuffixMatchesNextWord(nextRecitable, candidateSuffix))
					continue;

				prefix = muqattaat.ImlaeiText;
				suffix = candidateSuffix;
				return true;
			}

			return false;
		}

		private static bool PrefixMatchesMuqattaat(
			SessionWord muqattaat,
			string expectedNorm,
			string prefix)
		{
			var prefixNorm = ArabicNormalizer.Normalize(prefix);
			if (prefixNorm.Length == 0)
				return false;

			if (ArabicNormalizer.MatchLettersPrecomputed(
				    muqattaat.ImlaeiText,
				    expectedNorm,
				    prefix,
				    prefixNorm) != LetterMatchResult.None)
				return true;

			if (MuqattaatRegistry.SpokenMatches(expectedNorm, prefixNorm))
				return true;

			// ASR garble at the join (e.g. الام vs الم) — only when prefix length is close to expected.
			if (prefixNorm.Length >= expectedNorm.Length - 1
			    && prefixNorm.Length <= expectedNorm.Length + 1)
			{
				if (ArabicNormalizer.IsSimilarWord(muqattaat.ImlaeiText, prefix, 0.65))
					return true;

				return ArabicNormalizer.MatchLetters(muqattaat.ImlaeiText, prefix).IsMatch;
			}

			return false;
		}

		private static bool SuffixMatchesNextWord(SessionWord nextRecitable, string suffix)
		{
			var nextNorm = !string.IsNullOrWhiteSpace(nextRecitable.NormalizedText)
				? nextRecitable.NormalizedText
				: ArabicNormalizer.Normalize(nextRecitable.ImlaeiText);

			var suffixNorm = ArabicNormalizer.Normalize(suffix);
			if (suffixNorm.Length == 0)
				return false;

			if (ArabicNormalizer.MatchLettersPrecomputed(
				    nextRecitable.ImlaeiText,
				    nextNorm,
				    suffix,
				    suffixNorm) != LetterMatchResult.None)
				return true;

			// Chained merge (e.g. حمعسقاعبدوا → حم + عسق…): suffix only needs to start with the next word.
			for (var i = 1; i < suffix.Length; i++)
			{
				var prefix = suffix[..i];
				var prefixNorm = ArabicNormalizer.Normalize(prefix);
				if (ArabicNormalizer.MatchLettersPrecomputed(
					    nextRecitable.ImlaeiText,
					    nextNorm,
					    prefix,
					    prefixNorm) != LetterMatchResult.None)
					return true;
			}

			return false;
		}

		private static bool SuffixFullyMatchesNextWord(SessionWord nextRecitable, string suffix)
		{
			var nextNorm = !string.IsNullOrWhiteSpace(nextRecitable.NormalizedText)
				? nextRecitable.NormalizedText
				: ArabicNormalizer.Normalize(nextRecitable.ImlaeiText);

			var suffixNorm = ArabicNormalizer.Normalize(suffix);
			return suffixNorm.Length > 0
			       && ArabicNormalizer.MatchLettersPrecomputed(
				       nextRecitable.ImlaeiText,
				       nextNorm,
				       suffix,
				       suffixNorm) != LetterMatchResult.None;
		}

		private static bool NormWithinOneEdit(string a, string b)
		{
			if (string.Equals(a, b, StringComparison.Ordinal))
				return true;

			var lenDiff = Math.Abs(a.Length - b.Length);
			if (lenDiff > 1)
				return false;

			if (lenDiff == 1)
			{
				var longer = a.Length > b.Length ? a : b;
				var shorter = a.Length > b.Length ? b : a;
				for (var i = 0; i < longer.Length; i++)
				{
					var candidate = longer.Remove(i, 1);
					if (string.Equals(candidate, shorter, StringComparison.Ordinal))
						return true;
				}

				return false;
			}

			var mismatches = 0;
			for (var i = 0; i < a.Length; i++)
			{
				if (a[i] == b[i])
					continue;
				mismatches++;
				if (mismatches > 1)
					return false;
			}

			return mismatches == 1;
		}
	}
}
