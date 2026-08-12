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
	public void CompareNextWord_DoesNotJumpToLaterLillah()
	{
		var expected = CreateExpected(
			"ٱلرَّحۡمَٰنِ", "ٱلرَّحِيمِ", "١", "ٱلۡحَمۡدُ", "لِلَّهِ", "رَبِّ");

		var r = _engine.CompareNextWord(expected, 1, "لِلَّهِ");
		r.Evaluations.Should().Contain(e =>
			e.WordIndex == 1 && e.Status == WordStatus.Wrong && e.SpokenWord == "لِلَّهِ");
		r.Evaluations.Should().NotContain(e =>
			e.WordIndex == 4 && e.SpokenWord == "لِلَّهِ" && e.Status == WordStatus.Correct);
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
	public void CompareNextWord_DoesNotJumpTwoWords_Ahead()
	{
		// Long look-ahead used to mark intervening words Missing when ASR drifted.
		var expected = CreateExpected("يَوْمِ", "ٱلدِّينِ", "إِيَّاكَ");
		var r = _engine.CompareNextWord(expected, 0, "إِيَّاكَ");
		r.Evaluations.Should().ContainSingle(e => e.WordIndex == 0 && e.Status == WordStatus.Wrong);
		r.Evaluations.Should().NotContain(e => e.Status == WordStatus.Missing);
		r.Evaluations.Should().NotContain(e => e.WordIndex == 2 && e.Status == WordStatus.Correct);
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
}
