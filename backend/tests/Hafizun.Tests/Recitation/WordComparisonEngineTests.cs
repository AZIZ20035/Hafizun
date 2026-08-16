using FluentAssertions;
using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;
using Hafizun.Features.Recitation.Services;

namespace Hafizun.Tests.Recitation;

public class WordComparisonEngineTests
{
	private readonly WordComparisonEngine _engine = new();

	[Fact]
	public void CompareNextWord_ExactMatch_Advances()
	{
		var expected = CreateExpected("تبارك", "الذي");
		var r = _engine.CompareNextWord(expected, 0, "تبارك");
		r.Evaluations.Should().ContainSingle(e => e.Status == WordStatus.Correct && e.WordIndex == 0);
		r.NewCursor.Should().Be(1);
	}

	[Fact]
	public void CompareNextWord_Duha_WalLayl_MatchesDespiteShaddaOrthography()
	{
		// Production bug: mushaf وَٱلَّيۡلِ vs ASR وَاللَّيْلِ was Wrong.
		var expected = CreateExpected("وَٱلضُّحَىٰ", "١", "وَٱلَّيۡلِ", "إِذَا", "سَجَىٰ");

		var first = _engine.CompareNextWord(expected, 0, "وَالضُّحَى");
		first.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		first.NewCursor.Should().Be(2); // past الضحى + ١

		var second = _engine.CompareNextWord(expected, first.NewCursor, "وَاللَّيْلِ");
		second.Evaluations.Should().ContainSingle(e =>
			e.WordIndex == 2 &&
			e.Status == WordStatus.Correct &&
			e.SpokenWord == "وَاللَّيْلِ");
		second.NewCursor.Should().Be(3);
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
		// Bare ASR (no diacritics) must not spam "Missing tashkeel".
		r.Evaluations[0].Notes.Should().NotContain(n =>
			n.Message.Contains("tashkeel", StringComparison.OrdinalIgnoreCase));
	}

	[Fact]
	public void CompareNextWord_DifferentWord_IsWrong()
	{
		var expected = CreateExpected("الملك");
		var r = _engine.CompareNextWord(expected, 0, "المالك");
		r.Evaluations[0].Status.Should().Be(WordStatus.Wrong);
		r.NewCursor.Should().Be(1);
	}

	[Fact]
	public void Compare_Batch_ContinuesAfterWrong()
	{
		var expected = CreateExpected("تبارك", "الذي", "بيده", "الملك", "قدير");
		var spoken = new[] { "تبارك", "الذي", "بيده", "المالك", "قدير" };
		var r = _engine.Compare(expected, 0, spoken);
		r.Evaluations[3].Status.Should().Be(WordStatus.Wrong);
		r.Evaluations[4].Status.Should().Be(WordStatus.Correct);
		r.NewCursor.Should().Be(5);
	}

	[Fact]
	public void CompareNextWord_QuranicOrthography_Rahman()
	{
		var expected = CreateExpected("ٱلرَّحۡمَٰنِ");
		var r = _engine.CompareNextWord(expected, 0, "الرَّحْمَنِ");
		r.Evaluations[0].Status.Should().Be(WordStatus.Correct);
	}

	[Fact]
	public void CompareNextWord_SoftClitic_IsCorrect()
	{
		var expected = CreateExpected("إِيَّاكَ");
		var r = _engine.CompareNextWord(expected, 0, "وَإِيَّاكَ");
		r.Evaluations[0].Status.Should().Be(WordStatus.Correct);
		r.Evaluations[0].Notes.Should().Contain(n => n.Message == "Minor form difference");
	}

	[Fact]
	public void CompareNextWord_JumpToLillah_WithinK2_IsMissingThenCorrect()
	{
		// K=2: from الرحيم, لله is two recitable ahead (skip الرحيم + الحمد).
		var expected = CreateExpected(
			"ٱلرَّحۡمَٰنِ", "ٱلرَّحِيمِ", "١", "ٱلۡحَمۡدُ", "لِلَّهِ", "رَبِّ");

		var r = _engine.CompareNextWord(expected, 1, "لِلَّهِ");
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 4 && e.Status == WordStatus.Correct && e.SpokenWord == "لِلَّهِ");
		r.Evaluations.Should().NotContain(e => e.WordIndex == 1 && e.Status == WordStatus.Wrong);
	}

	[Fact]
	public void CompareNextWord_DoesNotJumpToLaterAllah()
	{
		// Common-word false realign used to mark intervening words Missing.
		var expected = CreateExpected("تَبَارَكَ", "ٱلَّذِي", "بِيَدِهِ", "ٱلۡمُلۡكُ", "ٱللَّهِ");
		var r = _engine.CompareNextWord(expected, 0, "ٱللَّهِ");
		r.Evaluations.Should().ContainSingle(e => e.WordIndex == 0 && e.Status == WordStatus.Wrong);
		r.Evaluations.Should().NotContain(e => e.Status == WordStatus.Missing);
		r.NewCursor.Should().Be(1);
	}

	[Fact]
	public void CompareNextWord_Allah_DoesNotMatch_Ilah()
	{
		var expected = CreateExpected("ٱللَّهِ");
		var r = _engine.CompareNextWord(expected, 0, "اله");
		r.Evaluations[0].Status.Should().Be(WordStatus.Wrong);
	}

	[Fact]
	public void CompareNextWord_LookAhead_SkipsOneWord_Only()
	{
		// v0.2.54: recover at most one skipped mushaf word.
		var expected = CreateExpected("يَوْمِ", "إِيَّاكَ");
		var r = _engine.CompareNextWord(expected, 0, "إِيَّاكَ");
		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
		r.NewCursor.Should().Be(2);
	}

	[Fact]
	public void CompareNextWord_JumpTwoRecitable_WithinK2_IsMissingThenCorrect()
	{
		// K=2 allows Missing يوم + الدين when spoken is إياك.
		var expected = CreateExpected("يَوْمِ", "ٱلدِّينِ", "إِيَّاكَ");
		var r = _engine.CompareNextWord(expected, 0, "إِيَّاكَ");
		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 2 && e.Status == WordStatus.Correct);
		r.NewCursor.Should().Be(3);
	}

	[Fact]
	public void CompareNextWord_WrongThenNextCorrect_Continues()
	{
		var expected = CreateExpected("تبارك", "الذي", "بيده");
		var wrong = _engine.CompareNextWord(expected, 0, "شيء");
		wrong.Evaluations[0].Status.Should().Be(WordStatus.Wrong);
		wrong.NewCursor.Should().Be(1);

		var next = _engine.CompareNextWord(expected, wrong.NewCursor, "الذي");
		next.Evaluations.Should().ContainSingle(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
		next.NewCursor.Should().Be(2);
	}

	[Fact]
	public void CompareNextWord_ResayPreviousAyahStart_IsExtra_KeepsCursor()
	{
		// Re-saying the prior ayah-start (unique among current + look-behind) is Extra, not Wrong.
		var expected = CreateExpected("تبارك", "الذي");
		var wrong = _engine.CompareNextWord(expected, 0, "شيء");
		wrong.NewCursor.Should().Be(1);

		var fix = _engine.CompareNextWord(expected, wrong.NewCursor, "تبارك");
		fix.Evaluations.Should().Contain(e =>
			e.WordIndex == 1 &&
			e.Status == WordStatus.Extra &&
			e.Notes.Any(n => n.Message == LockedTranscriptAligner.RepeatedAyahNote));
		fix.NewCursor.Should().Be(1);
	}

	[Fact]
	public void CompareNextWord_DuplicatePreviousAyahStart_IsExtra_KeepsCursor()
	{
		var expected = CreateExpected("وَلَا", "الضَّالِّينَ");
		var first = _engine.CompareNextWord(expected, 0, "وَلَا");
		first.NewCursor.Should().Be(1);

		var dup = _engine.CompareNextWord(expected, first.NewCursor, "وَلَا");
		dup.Evaluations.Should().Contain(e =>
			e.WordIndex == 1 &&
			e.Status == WordStatus.Extra &&
			e.Notes.Any(n => n.Message == LockedTranscriptAligner.RepeatedAyahNote));
		dup.NewCursor.Should().Be(1);
	}

	[Fact]
	public void CompareNextWord_AsrFragmentMa_IsWrong_NoCursorHold()
	{
		// Fragment hold removed; short ASR pieces that are not overshoot score Wrong.
		var expected = CreateExpected("مَالِكِ", "يَوْمِ");
		var r = _engine.CompareNextWord(expected, 0, "مَا");
		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Wrong);
		r.NewCursor.Should().Be(1);
	}

	[Fact]
	public void CompareNextWord_SpokenOvershoot_Malikin_IsCorrectSoft()
	{
		var expected = CreateExpected("مَٰلِكِ", "يَوْمِ");
		var r = _engine.CompareNextWord(expected, 0, "مَالِكِينَ");
		r.Evaluations.Should().Contain(e =>
			e.WordIndex == 0 &&
			e.Status == WordStatus.Correct &&
			e.SpokenWord == "مَالِكِينَ");
		r.NewCursor.Should().Be(1);
	}

	[Fact]
	public void CompareNextWord_BareSirat_OnMustaqim_SkipsExactWithinK2()
	{
		// Bare صراط exact-matches ayah-7 صراط within K=2 → Missing المستقيم + Correct صراط.
		var expected = CreateExpected("ٱلصِّرَٰطَ", "ٱلْمُسْتَقِيمَ", "صِرَٰطَ");
		var first = _engine.CompareNextWord(expected, 0, "الصِّرَاطَ");
		first.NewCursor.Should().Be(1);

		var bare = _engine.CompareNextWord(expected, 1, "صِرَاطَ");
		bare.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Missing);
		bare.Evaluations.Should().Contain(e => e.WordIndex == 2 && e.Status == WordStatus.Correct);
	}

	[Fact]
	public void CompareNextWord_AlDropSirat_StaysOnCurrent_NotSkipAhead()
	{
		// الصراط ↔ صراط is intentional ال-drop soft; must not Missing المستقيم to reach later صراط.
		var expected = CreateExpected("ٱلصِّرَٰطَ", "ٱلْمُسْتَقِيمَ", "صِرَٰطَ");
		var r = _engine.CompareNextWord(expected, 0, "صِرَاطَ");
		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().NotContain(e => e.Status == WordStatus.Missing);
		r.NewCursor.Should().Be(1);
	}

	[Fact]
	public void CompareNextWord_ExtraSpokenAfterEnd_IsExtra()
	{
		var expected = CreateAyahWords(
			(1, "بسم"), (1, "الله"), (1, "الرحمن"),
			(2, "الحمد"), (2, "لله"));

		var mid = _engine.Compare(expected, 0, ["بسم", "الله", "الرحمن", "الحمد", "لله"]);
		mid.NewCursor.Should().Be(5);

		var resay = _engine.CompareNextWord(expected, mid.NewCursor, "بسم");
		resay.Evaluations.Should().Contain(e => e.Status == WordStatus.Extra);
	}

	[Fact]
	public void CompareNextWord_SkipToDistinctiveWord_BeyondK2_UniqueWideSkip()
	{
		// Distinctive stem (نستعين, len≥5) unique in window → confirmed-by-uniqueness wide skip.
		var expected = CreateExpected("يَوْمِ", "ٱلدِّينِ", "إِيَّاكَ", "نَعْبُدُ", "وَإِيَّاكَ", "نَسْتَعِينُ");
		var r = _engine.CompareNextWord(expected, 0, "نستعين");
		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 5 && e.Status == WordStatus.Correct);
		r.NewCursor.Should().Be(6);
	}

	[Fact]
	public void Align_Fatiha_SkipRahim_LockHamd_IsMissingThenCorrect()
	{
		var expected = CreateExpected("ٱلرَّحْمَٰنِ", "ٱلرَّحِيمِ", "ٱلْحَمْدُ");
		var r = _engine.Compare(expected, 0, ["الرَّحْمَنِ", "الْحَمْدُ"]);
		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 2 && e.Status == WordStatus.Correct && e.SpokenWord == "الْحَمْدُ");
	}

	[Fact]
	public void Align_Fatiha_JumpNastaeenToSirat_K2MissingNoWrongCascade()
	{
		var expected = CreateExpected("نَسْتَعِينُ", "ٱهْدِنَا", "ٱلصِّرَٰطَ", "ٱلْمُسْتَقِيمَ");
		var r = _engine.Compare(expected, 0, ["الصِّرَاطَ"]);
		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 2 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().NotContain(e => e.Status == WordStatus.Wrong);
		r.NewCursor.Should().Be(3);
	}

	[Fact]
	public void OnLockedWord_CumulativeStableText_EmitsDeltaOnly()
	{
		var expected = CreateExpected("بِسْمِ", "اللَّهِ", "الرَّحْمَنِ");
		var r0 = _engine.OnLockedWord(expected, 0, new Hafizun.Features.Recitation.Models.LockedSpokenWord
		{
			WordIndex = 0,
			Words = ["بِسْمِ"],
			StableText = "بِسْمِ"
		});
		r0.Evaluations.Should().ContainSingle(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);

		var prior = new Dictionary<int, WordStatus> { [0] = WordStatus.Correct };
		var r1 = _engine.OnLockedWord(expected, r0.NewCursor, new Hafizun.Features.Recitation.Models.LockedSpokenWord
		{
			WordIndex = 1,
			Words = ["اللَّهِ"],
			StableText = "بِسْمِ اللَّهِ"
		}, prior);
		r1.Evaluations.Should().ContainSingle(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
		r1.Evaluations.Should().NotContain(e => e.WordIndex == 0);
	}

	[Fact]
	public void CompareNextWord_SkipAcrossAyahMarker_OneRecitable_IsMissing()
	{
		// Next *recitable* word (والليل) after marker — true one-word skip, not a multi-word jump.
		var expected = CreateAyahWords(
			(1, "والضحى"), (1, "١"),
			(2, "والليل"), (2, "إذا"), (2, "سجى"));

		var r = _engine.CompareNextWord(expected, 0, "والليل");
		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 2 && e.Status == WordStatus.Correct && e.SpokenWord == "والليل");
		r.NewCursor.Should().Be(3);
	}

	[Fact]
	public void Align_SkipOneAyah_MissingThenCorrect()
	{
		var expected = CreateAyahWords(
			(1, "بسم"), (1, "الله"), (1, "الرحمن"), (1, "الرحيم"),
			(2, "الحمد"), (2, "لله"), (2, "رب"), (2, "العالمين"),
			(3, "الرحمن"), (3, "الرحيم"));

		// Cursor on ayah 2; spoken jumps to ayah 3 start (+ confirmer).
		var r = _engine.Compare(expected, 4, ["الرحمن", "الرحيم"]);
		r.Evaluations.Should().Contain(e => e.WordIndex == 4 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 5 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 6 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 7 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e =>
			e.WordIndex == 8 && e.Status == WordStatus.Correct && e.SpokenWord == "الرحمن");
		r.Evaluations.Should().Contain(e =>
			e.WordIndex == 9 && e.Status == WordStatus.Correct && e.SpokenWord == "الرحيم");
		r.Evaluations.Should().NotContain(e => e.Status == WordStatus.Wrong);
		r.NewCursor.Should().Be(10);
	}

	[Fact]
	public void Align_SkipTwoAyahs_MissingThenCorrect()
	{
		var expected = CreateAyahWords(
			(1, "بسم"), (1, "الله"), (1, "الرحمن"), (1, "الرحيم"),
			(2, "الحمد"), (2, "لله"),
			(3, "الرحمن"), (3, "الرحيم"),
			(4, "مالك"), (4, "يوم"), (4, "الدين"));

		var r = _engine.Compare(expected, 4, ["مالك", "يوم"]);
		r.Evaluations.Should().Contain(e => e.WordIndex == 4 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 5 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 6 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 7 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e =>
			e.WordIndex == 8 && e.Status == WordStatus.Correct && e.SpokenWord == "مالك");
		r.NewCursor.Should().Be(10); // مالك + يوم
	}

	[Fact]
	public void Align_AlDropDoesNotTriggerAyahSkip()
	{
		// ال-drop soft on current must not Missing-jump to a later ayah-start صراط.
		var expected = CreateAyahWords(
			(6, "الصراط"), (6, "المستقيم"),
			(7, "صراط"), (7, "الذين"));

		var r = _engine.CompareNextWord(expected, 0, "صراط");
		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().NotContain(e => e.Status == WordStatus.Missing);
		r.NewCursor.Should().Be(1);
	}

	[Fact]
	public void Align_AmbiguousSharedToken_NoAyahSkipWithoutConfirmer()
	{
		// Two later ayahs start with the same word; single token cannot choose which.
		var expected = CreateAyahWords(
			(1, "aaa"), (1, "bbb"), (1, "ccc"), (1, "ddd"),
			(2, "shared"), (2, "x"),
			(3, "shared"), (3, "y"));

		var r = _engine.CompareNextWord(expected, 0, "shared");
		r.Evaluations.Should().ContainSingle(e => e.WordIndex == 0 && e.Status == WordStatus.Wrong);
		r.Evaluations.Should().NotContain(e => e.Status == WordStatus.Missing);
		r.NewCursor.Should().Be(1);
	}

	[Fact]
	public void Align_MidLineAyahResay_IsExtra_KeepsForwardCursor()
	{
		var expected = CreateAyahWords(
			(1, "بسم"), (1, "الله"), (1, "الرحمن"), (1, "الرحيم"),
			(2, "الحمد"), (2, "لله"),
			(3, "الرحمن"), (3, "الرحيم"));

		var spoken = new[]
		{
			"بسم", "الله", "الرحمن", "الرحيم",
			"الحمد", "لله",
			"بسم", "الله", "الرحمن", "الرحيم"
		};
		var r = _engine.Compare(expected, 0, spoken);

		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 4 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e =>
			e.Status == WordStatus.Extra &&
			e.Notes.Any(n => n.Message == LockedTranscriptAligner.RepeatedAyahNote));
		r.Evaluations.Should().NotContain(e => e.WordIndex == 6 && e.Status == WordStatus.Wrong);
		r.NewCursor.Should().Be(6); // after ayah 2; ayah 3 not consumed
	}

	[Fact]
	public void OnLockedWord_ResetStyleAyahResay_RewindsWithNote()
	{
		var expected = CreateAyahWords(
			(1, "بسم"), (1, "الله"), (1, "الرحمن"), (1, "الرحيم"),
			(2, "الحمد"), (2, "لله"),
			(3, "الرحمن"), (3, "الرحيم"));

		var prior = new Dictionary<int, WordStatus>();
		for (var i = 0; i < 6; i++)
			prior[i] = WordStatus.Correct;

		// Transcript reset; user re-says ayah 1 while cursor was mid-ayah 3 (index 7).
		var r = _engine.OnLockedWord(
			expected,
			cursor: 7,
			new Hafizun.Features.Recitation.Models.LockedSpokenWord
			{
				WordIndex = 0,
				Words = ["بسم"],
				StableText = "بسم"
			},
			prior);

		r.NewCursor.Should().Be(1);
		r.Evaluations.Should().Contain(e =>
			e.WordIndex == 0 &&
			e.Status == WordStatus.Correct &&
			e.Notes.Any(n => n.Message == LockedTranscriptAligner.RepeatedAyahNote));
	}

	[Fact]
	public void CompareNextWord_LookBehind_DoesNotJumpToMidAyahDistinctive()
	{
		// Saying الرحمن while on رب must not rewind to basmala الرحمن.
		var expected = CreateAyahWords(
			(1, "بسم"), (1, "الله"), (1, "الرحمن"), (1, "الرحيم"),
			(2, "الحمد"), (2, "لله"), (2, "رب"), (2, "العالمين"));

		var mid = _engine.Compare(expected, 0, ["بسم", "الله", "الرحمن", "الرحيم", "الحمد", "لله"]);
		mid.NewCursor.Should().Be(6); // on رب

		var r = _engine.CompareNextWord(expected, mid.NewCursor, "الرحمن");
		r.Evaluations.Should().ContainSingle(e => e.WordIndex == 6 && e.Status == WordStatus.Wrong);
		r.Evaluations.Should().NotContain(e => e.WordIndex == 2 && e.Status == WordStatus.Correct);
		r.NewCursor.Should().Be(7);
	}

	[Fact]
	public void CompareNextWord_PartialCompoundToken_IsWrong_Advances()
	{
		var expected = new List<SessionWord>
		{
			new() { GlobalIndex = 0, Text = "يَٰيَحۡيَىٰ", ImlaeiText = "يَا يَحْيَىٰ", NormalizedText = ArabicNormalizer.Normalize("يَا يَحْيَىٰ") },
			new() { GlobalIndex = 1, Text = "خُذِ", ImlaeiText = "خُذِ", NormalizedText = ArabicNormalizer.Normalize("خُذِ") }
		};

		var r = _engine.CompareNextWord(expected, 0, "شيء");
		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Wrong);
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
	public void Compare_SkipsAyahMarker()
	{
		var expected = CreateExpected("سَجَىٰ", "٢", "مَا");
		var r = _engine.CompareNextWord(expected, 1, "ما");
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.ExpectedWord == "٢");
		r.Evaluations.Should().Contain(e => e.WordIndex == 2 && e.Status == WordStatus.Correct);
	}

	[Fact]
	public void CompareNextWord_EmptyExpected_IsWrong_ThenScoresSpoken()
	{
		// Empty slot must not swallow the spoken token.
		var expected = CreateExpected("", "مَا");
		var r = _engine.CompareNextWord(expected, 0, "ما");
		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Wrong);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct && e.SpokenWord == "ما");
		r.NewCursor.Should().Be(2);
	}

	[Fact]
	public void CompareNextWord_Evaluations_AreSorted_WithMessages()
	{
		var expected = CreateExpected("يَوْمِ", "إِيَّاكَ");
		var r = _engine.CompareNextWord(expected, 0, "إِيَّاكَ");

		r.Evaluations.Select(e => e.WordIndex).Should().BeInAscendingOrder();
		r.Evaluations.Should().OnlyContain(e => !string.IsNullOrWhiteSpace(e.Message));
		r.Evaluations.Should().Contain(e =>
			e.Status == WordStatus.Missing && e.Message == "Skipped or missed word.");
		r.Evaluations.Should().Contain(e =>
			e.Status == WordStatus.Correct && e.WordIndex == 1);
	}

	[Fact]
	public void CompareNextWord_PrecomputedNorm_MatchesDuha()
	{
		var expected = CreateExpected("وَٱلَّيۡلِ");
		expected[0].NormalizedText.Should().NotBeNullOrEmpty();
		var r = _engine.CompareNextWord(expected, 0, "وَاللَّيْلِ");
		r.Evaluations[0].Status.Should().Be(WordStatus.Correct);
	}

	[Fact]
	public void CompareNextWord_ImlaeiText_MatchesImlaeiSpelling_ReturnsUthmaniText()
	{
		// Expected word has Uthmani Text and Imla'i ImlaeiText
		var expected = new List<SessionWord>
		{
			new SessionWord
			{
				GlobalIndex = 0,
				SurahNumber = 1,
				AyahNumber = 1,
				WordNumber = 1,
				Text = "ٱلرَّحۡمَٰنِ", // Uthmani
				ImlaeiText = "الرَّحْمَٰنِ", // Imla'i
				NormalizedText = ArabicNormalizer.Normalize("الرَّحْمَٰنِ")
			}
		};

		var r = _engine.CompareNextWord(expected, 0, "الرحمن");
		r.Evaluations[0].Status.Should().Be(WordStatus.Correct);
		r.Evaluations[0].ExpectedWord.Should().Be("ٱلرَّحۡمَٰنِ"); // Uthmani script retained in evaluation
	}

	[Fact]
	public void Compare_MultiTokenImlaei_SurahMaryam12_FullSequence_EvaluatesAllWordsCorrect()
	{
		// Surah Maryam 19:12: يَٰيَحۡيَىٰ خُذِ ٱلۡكِتَٰبَ بِقُوَّةٖۖ
		// Uthmani:  [0] يَٰيَحۡيَىٰ, [1] خُذِ, [2] ٱلۡكِتَٰبَ, [3] بِقُوَّةٖۖ
		// Imla'i:   [0] يَا يَحْيَىٰ (2 tokens!), [1] خُذِ, [2] الْكِتَابَ, [3] بِقُوَّةٍ ۖ
		var expected = new List<SessionWord>
		{
			new SessionWord { GlobalIndex = 0, Text = "يَٰيَحۡيَىٰ", ImlaeiText = "يَا يَحْيَىٰ", NormalizedText = ArabicNormalizer.Normalize("يَا يَحْيَىٰ") },
			new SessionWord { GlobalIndex = 1, Text = "خُذِ", ImlaeiText = "خُذِ", NormalizedText = ArabicNormalizer.Normalize("خُذِ") },
			new SessionWord { GlobalIndex = 2, Text = "ٱلۡكِتَٰبَ", ImlaeiText = "الْكِتَابَ", NormalizedText = ArabicNormalizer.Normalize("الْكِتَابَ") },
			new SessionWord { GlobalIndex = 3, Text = "بِقُوَّةٖۖ", ImlaeiText = "بِقُوَّةٍ ۖ", NormalizedText = ArabicNormalizer.Normalize("بِقُوَّةٍ") }
		};

		var spoken = new[] { "يا", "يحيى", "خذ", "الكتاب", "بقوة" };
		var result = _engine.Compare(expected, 0, spoken);

		foreach (var ev in result.Evaluations)
		{
			Console.WriteLine($"Index={ev.WordIndex}, Expected={ev.ExpectedWord}, Spoken={ev.SpokenWord}, Status={ev.Status}");
		}

		result.Evaluations.Should().HaveCount(4);
		result.Evaluations[0].Status.Should().Be(WordStatus.Correct);
		result.Evaluations[0].ExpectedWord.Should().Be("يَٰيَحۡيَىٰ");
		result.Evaluations[0].SpokenWord.Should().Be("يا يحيى");

		result.Evaluations[1].Status.Should().Be(WordStatus.Correct);
		result.Evaluations[1].ExpectedWord.Should().Be("خُذِ");

		result.Evaluations[2].Status.Should().Be(WordStatus.Correct);
		result.Evaluations[2].ExpectedWord.Should().Be("ٱلۡكِتَٰبَ");

		result.Evaluations[3].Status.Should().Be(WordStatus.Correct);
		result.Evaluations[3].ExpectedWord.Should().Be("بِقُوَّةٖۖ");

		result.NewCursor.Should().Be(4);
	}

	[Fact]
	public void Compare_StreamingSubTokens_BothTokensInOneCompare_CompletesCompound()
	{
		var expected = new List<SessionWord>
		{
			new SessionWord { GlobalIndex = 0, Text = "يَٰيَحۡيَىٰ", ImlaeiText = "يَا يَحْيَىٰ", NormalizedText = ArabicNormalizer.Normalize("يَا يَحْيَىٰ") },
			new SessionWord { GlobalIndex = 1, Text = "خُذِ", ImlaeiText = "خُذِ", NormalizedText = ArabicNormalizer.Normalize("خُذِ") }
		};

		var r = _engine.Compare(expected, 0, ["يا", "يحيى"]);
		r.Evaluations.Should().Contain(e =>
			e.WordIndex == 0 && e.Status == WordStatus.Correct && e.SpokenWord == "يا يحيى");
		r.NewCursor.Should().Be(1);
	}

	[Fact]
	public void Compare_MultiTokenImlaei_OmittedFirstToken_EvaluatesAsWrong()
	{
		var expected = new List<SessionWord>
		{
			new SessionWord { GlobalIndex = 0, Text = "يَٰيَحۡيَىٰ", ImlaeiText = "يَا يَحْيَىٰ", NormalizedText = ArabicNormalizer.Normalize("يَا يَحْيَىٰ") },
			new SessionWord { GlobalIndex = 1, Text = "خُذِ", ImlaeiText = "خُذِ", NormalizedText = ArabicNormalizer.Normalize("خُذِ") }
		};

		// User skipped "يا" and said "يحيى" directly
		var r = _engine.CompareNextWord(expected, 0, "يحيى");
		r.Evaluations[0].WordIndex.Should().Be(0);
		r.Evaluations[0].Status.Should().Be(WordStatus.Wrong);
		r.NewCursor.Should().Be(1);
	}

	[Fact]
	public void Compare_ConfirmedWideSkip_ThreeWords_MissingThenCorrect()
	{
		// Root bug: ASR drops الرحمن من تفاوت (3 words > K=2) then continues at فارجع.
		// Without confirmed wide-skip this cascades Wrong across the rest of the ayah.
		var expected = CreateExpected(
			"مَا", "تَرَىٰ", "فِي", "خَلْقِ",
			"ٱلرَّحۡمَٰنِ", "مِن", "تَفَٰوُتٖ",
			"فَٱرۡجِعِ", "ٱلۡبَصَرَ", "هَلۡ", "تَرَىٰ", "مِن", "فُطُورٖ");

		var spoken = new[]
		{
			"مَا", "تَرَى", "فِي", "خَلْقِ",
			"فَارْجِعِ", "الْبَصَرَ", "هَلْ", "تَرَى", "مِنْ", "فُتُورٍ"
		};

		var r = _engine.Compare(expected, 0, spoken);

		r.Evaluations.Should().Contain(e => e.WordIndex == 4 && e.Status == WordStatus.Missing); // الرحمن
		r.Evaluations.Should().Contain(e => e.WordIndex == 5 && e.Status == WordStatus.Missing); // من
		r.Evaluations.Should().Contain(e => e.WordIndex == 6 && e.Status == WordStatus.Missing); // تفاوت
		r.Evaluations.Should().Contain(e => e.WordIndex == 7 && e.Status == WordStatus.Correct && e.SpokenWord == "فَارْجِعِ");
		r.Evaluations.Should().Contain(e => e.WordIndex == 8 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 12 && e.Status == WordStatus.Correct); // فطور↔فتور soft
		r.Evaluations.Should().NotContain(e => e.Status == WordStatus.Wrong);
		r.NewCursor.Should().Be(13);
	}

	[Fact]
	public void CompareNextWord_SpokenTruncation_Huwa_IsCorrectSoft()
	{
		var expected = CreateExpected("وَهُوَ", "الْعَزِيزُ");
		var r = _engine.CompareNextWord(expected, 0, "وَهُ");
		r.Evaluations.Should().ContainSingle(e =>
			e.WordIndex == 0 &&
			e.Status == WordStatus.Correct &&
			e.SpokenWord == "وَهُ");
		r.NewCursor.Should().Be(1);
	}

	[Fact]
	public void CompareNextWord_Truncation_DoesNotMatchAlVsAlladhi()
	{
		var expected = CreateExpected("ٱلَّذِي", "خَلَقَ");
		var r = _engine.CompareNextWord(expected, 0, "ال");
		r.Evaluations.Should().ContainSingle(e => e.WordIndex == 0 && e.Status == WordStatus.Wrong);
	}

	[Fact]
	public void Compare_WideSkip_WithoutNextConfirmation_DoesNotJumpOnCommonWord()
	{
		// "من" beyond K=2 must not wide-skip (short stem, no confirmer).
		var expected = CreateExpected(
			"ٱلرَّحۡمَٰنِ", "تَفَٰوُتٖ", "فَٱرۡجِعِ", "ٱلۡبَصَرَ", "مِن", "فُطُورٖ");

		var r = _engine.CompareNextWord(expected, 0, "مِنْ");
		r.Evaluations.Should().ContainSingle(e => e.WordIndex == 0 && e.Status == WordStatus.Wrong);
		r.NewCursor.Should().Be(1);
	}

	[Fact]
	public void Compare_MulkAyah3Span_NoCascadeWrong()
	{
		// Production transcript span that previously shifted فارجع onto الرحمن, etc.
		var expected = CreateExpected(
			"ٱلَّذِي", "خَلَقَ", "سَبۡعَ", "سَمَٰوَٰتٖ", "طِبَاقٗا",
			"مَّا", "تَرَىٰ", "فِي", "خَلۡقِ",
			"ٱلرَّحۡمَٰنِ", "مِن", "تَفَٰوُتٖۖ",
			"فَٱرۡجِعِ", "ٱلۡبَصَرَ", "هَلۡ", "تَرَىٰ", "مِن", "فُطُورٖ");

		var spoken = new[]
		{
			"الَّذِي", "خَلَقَ", "سَبْعَ", "سَمَاوَاتٍ", "طِبَاقًا",
			"مَا", "تَرَى", "فِي", "خَلْقِ",
			"فَارْجِعِ", "الْبَصَرَ", "هَلْ", "تَرَى", "مِنْ", "فُتُورٍ"
		};

		var r = _engine.Compare(expected, 0, spoken);

		r.Evaluations.Where(e => e.Status == WordStatus.Missing).Select(e => e.WordIndex)
			.Should().BeEquivalentTo(new[] { 9, 10, 11 });
		r.Evaluations.Should().Contain(e => e.WordIndex == 12 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().NotContain(e =>
			e.Status == WordStatus.Wrong &&
			(e.SpokenWord.Contains("فَارْجِعِ", StringComparison.Ordinal)
			 || e.SpokenWord.Contains("الْبَصَرَ", StringComparison.Ordinal)
			 || e.SpokenWord.Contains("هَلْ", StringComparison.Ordinal)));
	}

	[Fact]
	public void Compare_FullGoodMulkAyah3_ZeroMissing()
	{
		// When the locked transcript contains every word, nothing may be marked Missing.
		var expected = CreateExpected(
			"مَا", "تَرَىٰ", "فِي", "خَلْقِ",
			"ٱلرَّحۡمَٰنِ", "مِن", "تَفَٰوُتٖ",
			"فَٱرۡجِعِ", "ٱلۡبَصَرَ", "هَلۡ", "تَرَىٰ", "مِن", "فُطُورٖ");

		var spoken = new[]
		{
			"مَا", "تَرَى", "فِي", "خَلْقِ",
			"الرَّحْمَنِ", "مِنْ", "تَفَاوُتٍ",
			"فَارْجِعِ", "الْبَصَرَ", "هَلْ", "تَرَى", "مِنْ", "فُتُورٍ"
		};

		var r = _engine.Compare(expected, 0, spoken);

		r.Evaluations.Should().NotContain(e => e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 4 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 7 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 12 && e.Status == WordStatus.Correct);
		r.NewCursor.Should().Be(13);
	}

	[Fact]
	public void Compare_CommonWordTrap_DoesNotMissingWhenWordStillInSpoken()
	{
		// At ترى, spoken من must not K=2-Missing ترى while ترى still appears later in the line.
		var expected = CreateExpected("هَلۡ", "تَرَىٰ", "مِن", "فُطُورٖ");
		var spoken = new[] { "هَلْ", "مِنْ", "تَرَى", "مِنْ", "فُتُورٍ" };

		var r = _engine.Compare(expected, 0, spoken);

		r.Evaluations.Should().NotContain(e => e.WordIndex == 1 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
	}

	[Fact]
	public void Compare_TrueSkip_AbsentWords_StillMissing()
	{
		// Real omission: skipped words absent from spoken + confirmer → Missing is correct.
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
	public void CompareNextWord_SimilarWordHold_DoesNotK2Skip()
	{
		// Spoken exact-matches the next word but is also similar to current → do not Missing-jump.
		var expected = CreateExpected("ٱلرَّحۡمَٰنِ", "ٱلرَّحِيمِ", "ٱلۡحَمۡدُ");
		var r = _engine.CompareNextWord(expected, 0, "الرَّحِيمِ");

		r.Evaluations.Should().NotContain(e => e.Status == WordStatus.Missing);
		// Either soft-Correct on الرحمن or Wrong — never skip to الرحيم as Missing span.
		r.Evaluations.Should().Contain(e => e.WordIndex == 0);
		r.Evaluations.Should().NotContain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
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
