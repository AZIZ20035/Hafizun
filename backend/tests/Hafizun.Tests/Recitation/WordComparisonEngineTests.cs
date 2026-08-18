using System.Diagnostics;
using FluentAssertions;
using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;
using Hafizun.Features.Recitation.Models;
using Hafizun.Features.Recitation.Services;

namespace Hafizun.Tests.Recitation;

/// <summary>
/// Phase 1–6 comparison engine: aligner, incremental OnLockedWord, recitation edges, live path, persisted take start.
/// </summary>
public class WordComparisonEngineTests
{
	private readonly WordComparisonEngine _engine = new();

	[Fact]
	public void CompareNextWord_SequentialExact_AdvancesCursor()
	{
		var expected = CreateExpected("تبارك", "الذي");
		var r = _engine.CompareNextWord(expected, 0, "تبارك");
		r.Evaluations.Should().ContainSingle(e => e.Status == WordStatus.Correct && e.WordIndex == 0);
		r.NewCursor.Should().Be(1);
	}

	[Fact]
	public void CompareNextWord_Soft_UthmaniVsImlaei_Shadda()
	{
		var expected = CreateExpected("وَٱلضُّحَىٰ", "١", "وَٱلَّيۡلِ", "إِذَا", "سَجَىٰ");

		var first = _engine.CompareNextWord(expected, 0, "وَالضُّحَى");
		first.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		first.NewCursor.Should().Be(2);

		var second = _engine.CompareNextWord(expected, first.NewCursor, "وَاللَّيْلِ");
		second.Evaluations.Should().ContainSingle(e =>
			e.WordIndex == 2 &&
			e.Status == WordStatus.Correct &&
			e.SpokenWord == "وَاللَّيْلِ");
		second.NewCursor.Should().Be(3);
	}

	[Fact]
	public void CompareNextWord_Soft_AlDrop_StaysOnCurrent()
	{
		var expected = CreateExpected("ٱلصِّرَٰطَ", "ٱلۡمُسۡتَقِيمَ", "صِرَٰطَ");
		var r = _engine.CompareNextWord(expected, 0, "صراط");
		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().NotContain(e => e.WordIndex == 0 && e.Status == WordStatus.Missing);
		r.NewCursor.Should().Be(1);
	}

	[Fact]
	public void CompareNextWord_TashkeelDifference_IsCorrectWithNote()
	{
		var expected = CreateExpected("الْمُلْكُ");
		var r = _engine.CompareNextWord(expected, 0, "الْمَلِكُ");
		r.Evaluations[0].Status.Should().Be(WordStatus.Correct);
		r.Evaluations[0].Notes.Should().Contain(n => n.Message == "Different harakah");
	}

	[Fact]
	public void CompareNextWord_MissingTashkeel_IsCorrect_WithoutFalseNote()
	{
		var expected = CreateExpected("كُلِّ");
		var r = _engine.CompareNextWord(expected, 0, "كل");
		r.Evaluations[0].Status.Should().Be(WordStatus.Correct);
		r.Evaluations[0].Notes.Should().NotContain(n =>
			n.Message.Contains("tashkeel", StringComparison.OrdinalIgnoreCase));
	}

	[Fact]
	public void Compare_SubstitutionThenContinue_NextWordCorrect()
	{
		var expected = CreateExpected("تبارك", "الذي", "بيده", "الملك", "قدير");
		var spoken = new[] { "تبارك", "الذي", "بيده", "المالك", "قدير" };
		var r = _engine.Compare(expected, 0, spoken);
		r.Evaluations.Should().Contain(e => e.WordIndex == 3 && e.Status == WordStatus.Wrong);
		r.Evaluations.Should().Contain(e => e.WordIndex == 4 && e.Status == WordStatus.Correct);
		r.NewCursor.Should().Be(5);
	}

	[Fact]
	public void Compare_CommonWordTrap_TaraRemainsCorrect()
	{
		var expected = CreateExpected("هَلۡ", "تَرَىٰ", "مِن", "فُطُورٖ");
		var spoken = new[] { "هَلْ", "مِنْ", "تَرَى", "مِنْ", "فُتُورٍ" };

		var r = _engine.Compare(expected, 0, spoken);

		r.Evaluations.Should().NotContain(e => e.WordIndex == 1 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
	}

	[Fact]
	public void Compare_TrueSkip_AbsentWordsMissing_LaterDistinctiveCorrect()
	{
		var expected = CreateExpected(
			"خَلْقِ", "ٱلرَّحۡمَٰنِ", "مِن", "تَفَٰوُتٖ", "فَٱرۡجِعِ", "ٱلۡبَصَرَ");
		var spoken = new[] { "خَلْقِ", "فَارْجِعِ", "الْبَصَرَ" };

		var r = _engine.Compare(expected, 0, spoken);

		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 2 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 3 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 4 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 5 && e.Status == WordStatus.Correct);
	}

	[Fact]
	public void Compare_AyahMarker_AutoCorrect_NotRecited()
	{
		var expected = CreateExpected("تبارك", "١", "الذي");
		var r = _engine.Compare(expected, 0, ["تبارك", "الذي"]);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 2 && e.Status == WordStatus.Correct);
		r.NewCursor.Should().Be(3);
	}

	[Fact]
	public void Compare_TrailingExtra_AfterLastWord()
	{
		var expected = CreateExpected("تبارك");
		var r = _engine.Compare(expected, 0, ["تبارك", "زيادة"]);
		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.Status == WordStatus.Extra && e.SpokenWord == "زيادة");
		r.NewCursor.Should().Be(1);
	}

	[Fact]
	public void CompareNextWord_Lillah_DoesNotMatch_Allah()
	{
		var expected = CreateExpected("ٱللَّهِ");
		var r = _engine.CompareNextWord(expected, 0, "لِلَّهِ");
		r.Evaluations[0].Status.Should().Be(WordStatus.Wrong);
	}

	[Fact]
	public void Compare_CompoundImlaei_ConsumesTwoSpokenTokens()
	{
		var expected = CreateExpected("يا يحيى", "خذ");
		var r = _engine.Compare(expected, 0, ["يا", "يحيى", "خذ"]);
		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
		r.NewCursor.Should().Be(2);
	}

	[Fact]
	public void CompareNextWord_PartialCompoundToken_IsWrong_Advances()
	{
		var expected = CreateExpected("يا يحيى", "خذ");
		var r = _engine.CompareNextWord(expected, 0, "يا");
		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Wrong);
		r.NewCursor.Should().Be(1);
	}

	[Fact]
	public void Compare_Occupancy_TokenInLockedLine_NeverMissing()
	{
		var expected = CreateExpected("هَلۡ", "تَرَىٰ", "مِن", "فُطُورٖ", "ثُمَّ");
		var spoken = new[] { "هل", "من", "ترى", "من", "فطور", "ثم" };

		var r = _engine.Compare(expected, 0, spoken);

		r.Evaluations.Should().NotContain(e => e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 3 && e.Status == WordStatus.Correct);
	}

	[Fact]
	public void Compare_Occupancy_TibaqaInSpoken_NotMissing()
	{
		var expected = CreateAyahWords(
			(3, "طِبَاقٗا"), (3, "مَا"), (3, "تَرَىٰ"), (3, "مِن"), (3, "فُطُورٖ"),
			(4, "ثُمَّ"), (4, "ٱرۡجِعِ"), (4, "ٱلۡبَصَرَ"));
		var spoken = new[] { "طباقا", "ثم", "ارجع" };

		var r = _engine.Compare(expected, 0, spoken);

		r.Evaluations.Should().NotContain(e => e.WordIndex == 0 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 5 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 6 && e.Status == WordStatus.Correct);
	}

	[Fact]
	public void Compare_WordOrderSwap_StrandedTokenHealsMissing()
	{
		// ASR locked two interior words out of order (crossing alignment). The DP inserts the
		// early token as an Extra and Deletes its word (Missing), even though the token is in the
		// line. Occupancy reclaim must flip that Missing back to Correct: a spoken token present
		// in the aligned line is never Missing. The trailing anchor keeps the swapped word interior
		// (a genuine Missing) rather than an unscored Hidden suffix.
		var expected = CreateExpected("تبارك", "الذي", "بيده", "الملك");
		var spoken = new[] { "تبارك", "بيده", "الذي", "الملك" };

		var r = _engine.Compare(expected, 0, spoken);

		r.Evaluations.Should().NotContain(e => e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 2 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 3 && e.Status == WordStatus.Correct);
		r.NewCursor.Should().Be(4);
	}

	[Fact]
	public void Compare_UnusedExpectedSuffix_StaysUnscored()
	{
		var expected = CreateExpected("تبارك", "الذي", "بيده", "الملك");
		var r = _engine.Compare(expected, 0, ["تبارك", "الذي"]);
		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().NotContain(e => e.WordIndex == 2);
		r.Evaluations.Should().NotContain(e => e.WordIndex == 3);
		r.Evaluations.Should().NotContain(e => e.Status == WordStatus.Missing);
		r.NewCursor.Should().Be(2);
	}

	[Fact]
	public void CompareNextWord_UthmaniSamawat_AsrImlaei_IsCorrect()
	{
		var expected = CreateExpected("سَمَٰوَٰتٖ");
		var r = _engine.CompareNextWord(expected, 0, "سماوات");
		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().NotContain(e => e.Status == WordStatus.Missing);
	}

	[Fact]
	public void Compare_LastWordCorrect_TrailingExtraDoesNotOverride()
	{
		var expected = CreateExpected("قَدِيرٞ");
		var r = _engine.Compare(expected, 0, ["قدير", "زيادة"]);

		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.Status == WordStatus.Extra && e.SpokenWord == "زيادة");
	}

	[Fact]
	public void Compare_Evaluations_AreSorted_WithMessages()
	{
		var expected = CreateExpected("أ", "ب", "ج");
		var r = _engine.Compare(expected, 0, ["أ", "ب", "ج"]);
		r.Evaluations.Select(e => e.WordIndex).Should().BeInAscendingOrder();
		r.Evaluations.Should().OnlyContain(e => !string.IsNullOrWhiteSpace(e.Message));
	}

	[Fact]
	public void OnLockedWord_CumulativeBismillah_EmitsDeltaOnly()
	{
		var expected = CreateExpected("بسم", "الله", "الرحمن");
		var first = _engine.OnLockedWord(expected, 0, Lock("بسم", 0, "بسم"));
		first.Evaluations.Should().ContainSingle(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		first.NewCursor.Should().Be(1);

		var statuses = ToStatuses(first);
		var second = _engine.OnLockedWord(
			expected,
			first.NewCursor,
			Lock("الله", 1, "بسم الله"),
			statuses,
			previousLockedLine: "بسم");

		second.Evaluations.Should().NotContain(e => e.WordIndex == 0);
		second.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
		second.NewCursor.Should().Be(2);
	}

	[Fact]
	public void OnLockedWord_DuplicateLock_EmitsNothing()
	{
		var expected = CreateExpected("بسم", "الله");
		var first = _engine.OnLockedWord(expected, 0, Lock("بسم", 0, "بسم"));
		var statuses = ToStatuses(first);

		var dup = _engine.OnLockedWord(
			expected,
			first.NewCursor,
			Lock("بسم", 0, "بسم"),
			statuses,
			previousLockedLine: "بسم");

		dup.Evaluations.Should().BeEmpty();
		dup.NewCursor.Should().Be(first.NewCursor);
	}

	[Fact]
	public void OnLockedWord_GapRepair_DoesNotFreezeLaterWords()
	{
		var expected = CreateExpected("هَلۡ", "تَرَىٰ", "مِن", "فُطُورٖ", "ثُمَّ");

		var skipped = _engine.OnLockedWord(expected, 0, Lock("فطور", 2, "هل ترى فطور"), takeStartCursor: 0);
		skipped.Evaluations.Should().Contain(e => e.WordIndex == 2 && e.Status == WordStatus.Missing);
		skipped.Evaluations.Should().Contain(e => e.WordIndex == 3 && e.Status == WordStatus.Correct);
		skipped.NewCursor.Should().Be(4);

		var statuses = ToStatuses(skipped);
		var repaired = _engine.OnLockedWord(
			expected,
			skipped.NewCursor,
			Lock("من", 2, "هل ترى من فطور"),
			statuses,
			previousLockedLine: "هل ترى فطور",
			takeStartCursor: 0);

		repaired.Evaluations.Should().NotContain(e => e.WordIndex == 0);
		repaired.Evaluations.Should().NotContain(e => e.WordIndex == 1);
		repaired.Evaluations.Should().Contain(e => e.WordIndex == 2 && e.Status == WordStatus.Correct);
		repaired.Evaluations.Should().NotContain(e => e.WordIndex == 4 && e.Status == WordStatus.Missing);
		repaired.NewCursor.Should().BeGreaterThanOrEqualTo(4);

		MergeStatuses(statuses, repaired);
		var later = _engine.OnLockedWord(
			expected,
			repaired.NewCursor,
			Lock("ثم", 4, "هل ترى من فطور ثم"),
			statuses,
			previousLockedLine: "هل ترى من فطور",
			takeStartCursor: 0);

		later.Evaluations.Should().Contain(e => e.WordIndex == 4 && e.Status == WordStatus.Correct);
		later.NewCursor.Should().Be(5);
	}

	[Fact]
	public void OnLockedWord_LaterTakeGapRepair_UsesPersistedTakeStart()
	{
		var prefix = Enumerable.Range(0, 60)
			.Select(i => (Ayah: 1, Text: $"ق{i:0000}ق{i:0000}"));
		var ayah = new (int Ayah, string Text)[]
		{
			(2, "هَلۡ"), (2, "تَرَىٰ"), (2, "مِن"), (2, "فُطُورٖ"), (2, "ثُمَّ")
		};
		var expected = CreateAyahWords(prefix.Concat(ayah).ToArray());
		const int takeStart = 60;

		var skipped = _engine.OnLockedWord(
			expected,
			takeStart,
			Lock("فطور", 2, "هل ترى فطور"),
			takeStartCursor: takeStart);
		skipped.Evaluations.Should().Contain(e => e.WordIndex == 62 && e.Status == WordStatus.Missing);
		skipped.Evaluations.Should().Contain(e => e.WordIndex == 63 && e.Status == WordStatus.Correct);
		skipped.NewCursor.Should().Be(64);

		var statuses = ToStatuses(skipped);
		var repaired = _engine.OnLockedWord(
			expected,
			skipped.NewCursor,
			Lock("من", 2, "هل ترى من فطور"),
			statuses,
			previousLockedLine: "هل ترى فطور",
			takeStartCursor: takeStart);

		repaired.Evaluations.Should().NotContain(e => e.WordIndex < takeStart);
		repaired.Evaluations.Should().NotContain(e => e.WordIndex == 61);
		repaired.Evaluations.Should().Contain(e => e.WordIndex == 62 && e.Status == WordStatus.Correct);
		repaired.Evaluations.Should().NotContain(e =>
			e.Status == WordStatus.Extra && e.WordIndex == 61);
		repaired.NewCursor.Should().BeGreaterThanOrEqualTo(64);
	}

	[Fact]
	public void OnLockedWord_RewriteShorterLine_CursorDoesNotJumpBackward()
	{
		var expected = CreateExpected("بسم", "الله", "الرحمن");
		var grown = _engine.OnLockedWord(expected, 0, Lock("الله", 1, "بسم الله"));
		grown.NewCursor.Should().Be(2);
		var statuses = ToStatuses(grown);

		var shrunk = _engine.OnLockedWord(
			expected,
			grown.NewCursor,
			Lock("بسم", 0, "بسم"),
			statuses,
			previousLockedLine: "بسم الله",
			takeStartCursor: 0);

		shrunk.NewCursor.Should().Be(grown.NewCursor);
	}

	[Fact]
	public void CompareNextWord_SimilarAdjacentRahmanRahim_DoesNotSkip()
	{
		var expected = CreateExpected("ٱلرَّحۡمَٰنِ", "ٱلرَّحِيمِ", "ٱلۡحَمۡدُ");
		var r = _engine.CompareNextWord(expected, 0, "الرَّحِيمِ");

		r.Evaluations.Should().NotContain(e => e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 0);
		r.Evaluations.Should().NotContain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
	}

	[Fact]
	public void Compare_SkipOneAyah_InterveningMissing_LaterAyahCorrect()
	{
		var expected = CreateAyahWords(
			(1, "بسم"), (1, "الله"), (1, "الرحمن"), (1, "الرحيم"),
			(2, "الحمد"), (2, "لله"), (2, "رب"), (2, "العالمين"),
			(3, "الرحمن"), (3, "الرحيم"));

		var r = _engine.Compare(expected, 4, ["الرحمن", "الرحيم"]);
		r.Evaluations.Should().Contain(e => e.WordIndex == 4 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 5 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 6 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 7 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e =>
			e.WordIndex == 8 && e.Status == WordStatus.Correct && e.SpokenWord == "الرحمن");
		r.Evaluations.Should().Contain(e =>
			e.WordIndex == 9 && e.Status == WordStatus.Correct && e.SpokenWord == "الرحيم");
		r.NewCursor.Should().Be(10);
	}

	[Fact]
	public void CompareNextWord_ResayPreviousAyahStart_IsExtra_KeepsCursor()
	{
		var expected = CreateAyahWords(
			(1, "بسم"), (1, "الله"),
			(2, "الحمد"), (2, "لله"));

		var r = _engine.CompareNextWord(expected, 2, "بسم");
		r.Evaluations.Should().Contain(e =>
			e.Status == WordStatus.Extra &&
			e.Notes.Any(n => n.Message == TranscriptAligner.RepeatedAyahNote));
		r.NewCursor.Should().Be(2);
	}

	[Fact]
	public void Compare_SpokenBeyondMushafEnd_IsExtra()
	{
		var expected = CreateExpected("تبارك");
		var r = _engine.Compare(expected, 1, ["زيادة"]);
		r.Evaluations.Should().Contain(e => e.Status == WordStatus.Extra && e.SpokenWord == "زيادة");
		r.NewCursor.Should().Be(1);
	}

	[Fact]
	public void Compare_FullMulkAyah3_UthmaniVsUndiacritizedAsr_ZeroFalseMissing()
	{
		var expected = CreateExpected(
			"ٱلَّذِي", "خَلَقَ", "سَبۡعَ", "سَمَٰوَٰتٖ", "طِبَاقٗا",
			"مَا", "تَرَىٰ", "فِي", "خَلۡقِ",
			"ٱلرَّحۡمَٰنِ", "مِن", "تَفَٰوُتٖ",
			"فَٱرۡجِعِ", "ٱلۡبَصَرَ", "هَلۡ", "تَرَىٰ", "مِن", "فُطُورٖ");

		var spoken = new[]
		{
			"الذي", "خلق", "سبع", "سماوات", "طباقا",
			"ما", "ترى", "في", "خلق",
			"الرحمن", "من", "تفاوت",
			"فارجع", "البصر", "هل", "ترى", "من", "فطور"
		};

		var r = _engine.Compare(expected, 0, spoken);

		r.Evaluations.Should().NotContain(e => e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 3 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 4 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 17 && e.Status == WordStatus.Correct);
		r.NewCursor.Should().Be(18);
	}

	[Fact]
	public void Compare_CommonParticleInsertionMidAyah_DoesNotShiftRest()
	{
		var expected = CreateExpected("تبارك", "الذي", "بيده", "الملك", "قدير");
		var spoken = new[] { "تبارك", "الذي", "في", "بيده", "الملك", "قدير" };

		var r = _engine.Compare(expected, 0, spoken);

		r.Evaluations.Should().Contain(e => e.Status == WordStatus.Extra && e.SpokenWord == "في");
		r.Evaluations.Should().Contain(e => e.WordIndex == 2 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 3 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 4 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().NotContain(e => e.Status == WordStatus.Missing);
		r.NewCursor.Should().Be(5);
	}

	[Fact]
	public void Compare_WrongWordInMiddle_DoesNotFreezeRemainder()
	{
		var expected = CreateExpected("تبارك", "الذي", "بيده", "الملك", "قدير");
		var spoken = new[] { "تبارك", "الذي", "بيده", "المالك", "قدير" };

		var r = _engine.Compare(expected, 0, spoken);

		r.Evaluations.Should().Contain(e => e.WordIndex == 3 && e.Status == WordStatus.Wrong);
		r.Evaluations.Should().Contain(e => e.WordIndex == 4 && e.Status == WordStatus.Correct);
		r.NewCursor.Should().Be(5);
	}

	[Fact]
	public void OnLockedWord_LongSession_StaysInteractive()
	{
		const int n = 2000;
		const int locks = 200;
		var expected = Enumerable.Range(0, n)
			.Select(i => new SessionWord
			{
				GlobalIndex = i,
				SurahNumber = 2,
				AyahNumber = i / 20 + 1,
				WordNumber = i + 1,
				Text = $"ق{i:0000}ق{i:0000}",
				ImlaeiText = $"ق{i:0000}ق{i:0000}",
				NormalizedText = ArabicNormalizer.Normalize($"ق{i:0000}ق{i:0000}")
			})
			.ToList();

		var spoken = new List<string>();
		var cursor = 0;
		Dictionary<int, WordStatus>? prior = null;
		string? previousLine = null;

		_ = _engine.OnLockedWord(expected, 0, new LockedSpokenWord
		{
			WordIndex = 0,
			Words = [expected[0].Text],
			StableText = expected[0].Text
		});

		var worst = TimeSpan.Zero;

		for (var i = 0; i < locks; i++)
		{
			spoken.Add(expected[i].Text);
			var line = string.Join(" ", spoken);
			var locked = new LockedSpokenWord
			{
				WordIndex = i,
				Words = [expected[i].Text],
				StableText = line
			};

			var sw = Stopwatch.StartNew();
			var r = _engine.OnLockedWord(expected, cursor, locked, prior, previousLine);
			sw.Stop();
			if (sw.Elapsed > worst)
				worst = sw.Elapsed;

			previousLine = line;
			cursor = r.NewCursor;
			prior ??= [];
			foreach (var e in r.Evaluations)
			{
				if (e.Status != WordStatus.Extra)
					prior[e.WordIndex] = e.Status;
			}
		}

		worst.Should().BeLessThan(TimeSpan.FromMilliseconds(50));
		cursor.Should().Be(locks);
	}

	private static LockedSpokenWord Lock(string text, int index, string stable) =>
		new()
		{
			WordIndex = index,
			Words = [text],
			StableText = stable
		};

	private static Dictionary<int, WordStatus> ToStatuses(WordComparisonResult result) =>
		result.Evaluations
			.Where(e => e.Status != WordStatus.Extra)
			.GroupBy(e => e.WordIndex)
			.ToDictionary(g => g.Key, g => g.Last().Status);

	private static void MergeStatuses(Dictionary<int, WordStatus> prior, WordComparisonResult result)
	{
		foreach (var e in result.Evaluations)
		{
			if (e.Status == WordStatus.Extra)
				continue;
			prior[e.WordIndex] = e.Status;
		}
	}

	private static List<SessionWord> CreateExpected(params string[] words) =>
		words
			.Select((text, index) => new SessionWord
			{
				GlobalIndex = index,
				SurahNumber = 1,
				AyahNumber = 1,
				WordNumber = index + 1,
				Text = text,
				ImlaeiText = text,
				NormalizedText = ArabicNormalizer.Normalize(text)
			})
			.ToList();

	private static List<SessionWord> CreateAyahWords(params (int Ayah, string Text)[] words) =>
		words
			.Select((w, index) => new SessionWord
			{
				GlobalIndex = index,
				SurahNumber = 1,
				AyahNumber = w.Ayah,
				WordNumber = index + 1,
				Text = w.Text,
				ImlaeiText = w.Text,
				NormalizedText = ArabicNormalizer.Normalize(w.Text)
			})
			.ToList();
}
