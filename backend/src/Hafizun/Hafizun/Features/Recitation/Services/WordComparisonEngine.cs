using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;
using Microsoft.Extensions.Logging;

namespace Hafizun.Features.Recitation.Services
{
	public interface IWordComparisonEngine
	{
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

	public sealed class WordComparisonEngine : IWordComparisonEngine
	{
		private const int LookAheadWindow = 12;

		private readonly ILogger<WordComparisonEngine> logger;

		public WordComparisonEngine(ILogger<WordComparisonEngine> logger)
		{
			this.logger = logger;
		}

		public WordComparisonResult Compare(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			IReadOnlyList<string> spokenWords)
		{
			ArgumentNullException.ThrowIfNull(expectedWords);
			ArgumentNullException.ThrowIfNull(spokenWords);

			if (cursor < 0)
				cursor = 0;

			logger.LogInformation(
				"[Compare] START cursor={Cursor}, expectedCount={ExpectedCount}, spokenCount={SpokenCount}, spoken=[{Spoken}]",
				cursor,
				expectedWords.Count,
				spokenWords.Count,
				string.Join(" | ", spokenWords));

			var evaluations = new List<WordEvaluation>();
			var currentCursor = SkipNonRecitableMarkers(expectedWords, cursor, evaluations);

			if (currentCursor < expectedWords.Count)
			{
				var upcoming = expectedWords
					.Skip(currentCursor)
					.Take(Math.Min(10, expectedWords.Count - currentCursor))
					.Select(w => $"[{w.GlobalIndex}]{w.Text}");
				logger.LogInformation(
					"[Compare] Upcoming expected from cursor: {Upcoming}",
					string.Join(" | ", upcoming));
			}
			else
			{
				logger.LogWarning(
					"[Compare] Cursor {Cursor} is at/past end of expected words ({Count}). Nothing to compare.",
					currentCursor,
					expectedWords.Count);
			}

			// Python often resends the full sentence in each final — drop the already-matched prefix.
			var spokenStart = FindSpokenStartAfterReplay(expectedWords, currentCursor, spokenWords);
			if (spokenStart > 0)
			{
				logger.LogInformation(
					"[Compare] Cumulative final detected — skipping first {Count} spoken word(s) already matched before cursor.",
					spokenStart);
			}

			for (var spokenIndex = spokenStart; spokenIndex < spokenWords.Count; spokenIndex++)
			{
				var spokenRaw = spokenWords[spokenIndex];
				if (string.IsNullOrWhiteSpace(spokenRaw))
					continue;

				currentCursor = SkipNonRecitableMarkers(expectedWords, currentCursor, evaluations);

				if (currentCursor >= expectedWords.Count)
				{
					logger.LogWarning(
						"[Compare] No more expected words. Remaining spoken ignored starting at '{Spoken}'",
						spokenRaw);
					break;
				}

				var expected = expectedWords[currentCursor];
				var expectedText = expected.Text ?? string.Empty;
				var spoken = spokenRaw.Trim();

				var expectedNormalized = ArabicNormalizer.Normalize(expectedText);
				var spokenNormalized = ArabicNormalizer.Normalize(spoken);
				var lettersMatch = ArabicNormalizer.LettersMatch(expectedText, spoken);

				logger.LogInformation(
					"[Compare] Step spoken#{SpokenIndex}: cursor={Cursor}, wordIndex={WordIndex} | expected='{Expected}' → norm='{ExpectedNorm}' | spoken='{Spoken}' → norm='{SpokenNorm}' | lettersMatch={LettersMatch}",
					spokenIndex,
					currentCursor,
					expected.GlobalIndex,
					expectedText,
					expectedNormalized,
					spoken,
					spokenNormalized,
					lettersMatch);

				if (lettersMatch)
				{
					var notes = BuildNotes(expectedText, spoken);
					evaluations.Add(new WordEvaluation
					{
						WordIndex = expected.GlobalIndex,
						ExpectedWord = expectedText,
						SpokenWord = spoken,
						Status = WordStatus.Correct,
						Notes = notes
					});

					currentCursor++;

					logger.LogInformation(
						"[Compare] MATCH → Correct. wordIndex={WordIndex}, notes={NoteCount}, newCursor={NewCursor}. Notes: {Notes}",
						expected.GlobalIndex,
						notes.Count,
						currentCursor,
						notes.Count == 0
							? "(none)"
							: string.Join("; ", notes.Select(n => $"{n.Type}:{n.Message}")));
				}
				else
				{
					var lookAheadIndex = FindLookAheadMatch(expectedWords, currentCursor, spoken);
					if (lookAheadIndex is int target && target > currentCursor)
					{
						logger.LogWarning(
							"[Compare] REALIGN spoken='{Spoken}' matches wordIndex={Target} (cursor was {Cursor}). Marking skipped expected as Missing.",
							spoken,
							expectedWords[target].GlobalIndex,
							currentCursor);

						for (var miss = currentCursor; miss < target; miss++)
						{
							if (ArabicNormalizer.IsNonRecitableMarker(expectedWords[miss].Text))
							{
								evaluations.Add(new WordEvaluation
								{
									WordIndex = expectedWords[miss].GlobalIndex,
									ExpectedWord = expectedWords[miss].Text ?? string.Empty,
									SpokenWord = string.Empty,
									Status = WordStatus.Correct,
									Notes = []
								});
								continue;
							}

							evaluations.Add(new WordEvaluation
							{
								WordIndex = expectedWords[miss].GlobalIndex,
								ExpectedWord = expectedWords[miss].Text ?? string.Empty,
								SpokenWord = string.Empty,
								Status = WordStatus.Missing,
								Notes =
								[
									new EvaluationNote
									{
										Type = EvaluationNoteType.Pronunciation,
										Message = "Skipped or missed word."
									}
								]
							});
						}

						var matched = expectedWords[target];
						var notes = BuildNotes(matched.Text ?? string.Empty, spoken);
						evaluations.Add(new WordEvaluation
						{
							WordIndex = matched.GlobalIndex,
							ExpectedWord = matched.Text ?? string.Empty,
							SpokenWord = spoken,
							Status = WordStatus.Correct,
							Notes = notes
						});

						currentCursor = target + 1;
					}
					else
					{
						evaluations.Add(new WordEvaluation
						{
							WordIndex = expected.GlobalIndex,
							ExpectedWord = expectedText,
							SpokenWord = spoken,
							Status = WordStatus.Wrong,
							Notes =
							[
								new EvaluationNote
								{
									Type = EvaluationNoteType.Pronunciation,
									Message = "Different word."
								}
							]
						});

						currentCursor++;

						logger.LogWarning(
							"[Compare] MISMATCH → Wrong. wordIndex={WordIndex}, expectedNorm='{ExpectedNorm}', spokenNorm='{SpokenNorm}'. Cursor ADVANCES to {NewCursor}. Continuing batch.",
							expected.GlobalIndex,
							expectedNormalized,
							spokenNormalized,
							currentCursor);
					}
				}
			}

			currentCursor = SkipNonRecitableMarkers(expectedWords, currentCursor, evaluations);

			logger.LogInformation(
				"[Compare] END startCursor={StartCursor}, newCursor={NewCursor}, evaluationCount={Count}, statuses=[{Statuses}]",
				cursor,
				currentCursor,
				evaluations.Count,
				string.Join(", ", evaluations.Select(e => $"{e.WordIndex}:{e.Status}")));

			return new WordComparisonResult
			{
				Evaluations = evaluations,
				NewCursor = currentCursor
			};
		}

		/// <summary>
		/// Advances past ayah numbers / digit-only tokens the user never recites.
		/// </summary>
		private int SkipNonRecitableMarkers(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			List<WordEvaluation> evaluations)
		{
			while (cursor < expectedWords.Count &&
			       ArabicNormalizer.IsNonRecitableMarker(expectedWords[cursor].Text))
			{
				var marker = expectedWords[cursor];
				logger.LogInformation(
					"[Compare] Skipping non-recitable marker wordIndex={WordIndex} text='{Text}'",
					marker.GlobalIndex,
					marker.Text);

				evaluations.Add(new WordEvaluation
				{
					WordIndex = marker.GlobalIndex,
					ExpectedWord = marker.Text ?? string.Empty,
					SpokenWord = string.Empty,
					Status = WordStatus.Correct,
					Notes = []
				});

				cursor++;
			}

			return cursor;
		}

		/// <summary>
		/// If spoken matches a near-future expected word, return that index so we can realign
		/// (marks intermediates as Missing). Fixes cursor desync after ASR skips/garbles words.
		/// </summary>
		private static int? FindLookAheadMatch(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			string spoken)
		{
			var end = Math.Min(expectedWords.Count, cursor + 1 + LookAheadWindow);
			for (var i = cursor + 1; i < end; i++)
			{
				if (ArabicNormalizer.IsNonRecitableMarker(expectedWords[i].Text))
					continue;

				if (ArabicNormalizer.LettersMatch(expectedWords[i].Text, spoken))
					return i;
			}

			return null;
		}

		/// <summary>
		/// If the final repeats words already accepted before <paramref name="cursor"/>,
		/// return how many leading spoken words to skip.
		/// </summary>
		private static int FindSpokenStartAfterReplay(
			IReadOnlyList<SessionWord> expectedWords,
			int cursor,
			IReadOnlyList<string> spokenWords)
		{
			if (cursor <= 0 || spokenWords.Count == 0)
				return 0;

			var precedingNorms = new List<string>();
			for (var i = 0; i < cursor; i++)
			{
				if (ArabicNormalizer.IsNonRecitableMarker(expectedWords[i].Text))
					continue;

				precedingNorms.Add(expectedWords[i].Text ?? string.Empty);
			}

			if (precedingNorms.Count == 0)
				return 0;

			var maxK = Math.Min(spokenWords.Count, precedingNorms.Count);
			for (var k = maxK; k >= 1; k--)
			{
				var matches = true;
				for (var j = 0; j < k; j++)
				{
					if (!ArabicNormalizer.LettersMatch(precedingNorms[precedingNorms.Count - k + j], spokenWords[j]))
					{
						matches = false;
						break;
					}
				}

				if (matches)
					return k;
			}

			return 0;
		}

		private static List<EvaluationNote> BuildNotes(string expected, string spoken)
		{
			if (string.Equals(expected, spoken, StringComparison.Ordinal))
				return [];

			var expectedMarks = ArabicNormalizer.SignificantHarakatSignature(expected);
			var spokenMarks = ArabicNormalizer.SignificantHarakatSignature(spoken);

			// Orthography-only differences (ۡ vs ْ, ٱ vs ا, dagger alef, etc.) → no note.
			if (string.Equals(expectedMarks, spokenMarks, StringComparison.Ordinal))
				return [];

			if (ArabicNormalizer.HasStandardHarakat(expected) && !ArabicNormalizer.HasStandardHarakat(spoken))
			{
				return
				[
					new EvaluationNote
					{
						Type = EvaluationNoteType.Tashkeel,
						Message = "Missing tashkeel information"
					}
				];
			}

			if (!ArabicNormalizer.HasStandardHarakat(expected) && ArabicNormalizer.HasStandardHarakat(spoken))
			{
				return
				[
					new EvaluationNote
					{
						Type = EvaluationNoteType.Tashkeel,
						Message = "Extra tashkeel information"
					}
				];
			}

			// Real vowel/shadda difference (e.g. رَب vs رُب).
			return
			[
				new EvaluationNote
				{
					Type = EvaluationNoteType.Tashkeel,
					Message = "Different harakah"
				}
			];
		}
	}
}
