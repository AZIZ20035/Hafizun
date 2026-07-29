using FluentAssertions;
using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;
using Hafizun.Features.Recitation.Services;
using Microsoft.Extensions.Logging.Abstractions;

namespace Hafizun.Tests.Recitation;

public class WordComparisonEngineTests
{
	private readonly WordComparisonEngine _engine = new(NullLogger<WordComparisonEngine>.Instance);

	[Fact]
	public void Compare_ExactMatch_IsCorrectWithNoNotes_AndAdvancesCursor()
	{
		var expected = CreateExpected("تبارك", "الذي", "بيده", "الْمُلْكُ");
		var spoken = new[] { "تبارك", "الذي", "بيده", "الْمُلْكُ" };

		var result = _engine.Compare(expected, cursor: 0, spoken);

		result.Evaluations.Should().HaveCount(4);
		result.Evaluations.Should().OnlyContain(e => e.Status == WordStatus.Correct);
		result.Evaluations.Should().OnlyContain(e => e.Notes.Count == 0);
		result.NewCursor.Should().Be(4);
	}

	[Fact]
	public void Compare_TashkeelDifference_IsCorrectWithNote_AndAdvancesCursor()
	{
		var expected = CreateExpected("الْمُلْكُ");
		var spoken = new[] { "الْمَلِكُ" };

		var result = _engine.Compare(expected, cursor: 0, spoken);

		result.Evaluations.Should().HaveCount(1);
		var evaluation = result.Evaluations[0];
		evaluation.Status.Should().Be(WordStatus.Correct);
		evaluation.ExpectedWord.Should().Be("الْمُلْكُ");
		evaluation.SpokenWord.Should().Be("الْمَلِكُ");
		evaluation.Notes.Should().ContainSingle();
		evaluation.Notes[0].Type.Should().Be(EvaluationNoteType.Tashkeel);
		evaluation.Notes[0].Message.Should().Be("Different harakah");
		result.NewCursor.Should().Be(1);
	}

	[Fact]
	public void Compare_MissingTashkeel_IsCorrectWithMissingNote()
	{
		var expected = CreateExpected("وَهُوَ", "عَلَىٰ", "كُلِّ", "شَيْءٍ", "قَدِيرٌ");
		var spoken = new[] { "وهو", "على", "كل", "شيء", "قدير" };

		var result = _engine.Compare(expected, cursor: 0, spoken);

		result.Evaluations.Should().HaveCount(5);
		result.Evaluations.Should().OnlyContain(e => e.Status == WordStatus.Correct);
		result.NewCursor.Should().Be(5);

		result.Evaluations[0].Notes.Should().ContainSingle(n =>
			n.Type == EvaluationNoteType.Tashkeel &&
			n.Message == "Missing tashkeel information");
	}

	[Fact]
	public void Compare_DifferentWord_IsWrong_AndAdvancesCursor()
	{
		var expected = CreateExpected("الملك");
		var spoken = new[] { "المالك" };

		var result = _engine.Compare(expected, cursor: 0, spoken);

		result.Evaluations.Should().HaveCount(1);
		result.Evaluations[0].Status.Should().Be(WordStatus.Wrong);
		result.Evaluations[0].Notes.Should().ContainSingle(n =>
			n.Type == EvaluationNoteType.Pronunciation &&
			n.Message == "Different word.");
		result.NewCursor.Should().Be(1);
	}

	[Fact]
	public void Compare_ContinuesAfterWrong_DoesNotStopBatch()
	{
		var expected = CreateExpected("تبارك", "الذي", "بيده", "الملك", "قدير");
		var spoken = new[] { "تبارك", "الذي", "بيده", "المالك", "قدير" };

		var result = _engine.Compare(expected, cursor: 0, spoken);

		result.Evaluations.Should().HaveCount(5);
		result.Evaluations[0].Status.Should().Be(WordStatus.Correct);
		result.Evaluations[1].Status.Should().Be(WordStatus.Correct);
		result.Evaluations[2].Status.Should().Be(WordStatus.Correct);
		result.Evaluations[3].Status.Should().Be(WordStatus.Wrong);
		result.Evaluations[4].Status.Should().Be(WordStatus.Correct);
		result.NewCursor.Should().Be(5);
	}

	[Fact]
	public void Compare_QuranicOrthographyOnly_IsCorrectWithNoNotes()
	{
		var expected = CreateExpected("بِسۡمِ", "ٱللَّهِ", "ٱلرَّحۡمَٰنِ", "ٱلرَّحِيمِ");
		var spoken = new[] { "بِسْمِ", "اللَّهِ", "الرَّحْمَنِ", "الرَّحِيمِ" };

		var result = _engine.Compare(expected, cursor: 0, spoken);

		result.Evaluations.Should().HaveCount(4);
		result.Evaluations.Should().OnlyContain(e => e.Status == WordStatus.Correct);
		result.Evaluations.Should().OnlyContain(e => e.Notes.Count == 0);
		result.NewCursor.Should().Be(4);
	}

	[Fact]
	public void Compare_RealHarakahDifference_KeepsTashkeelNote()
	{
		var expected = CreateExpected("رَبِّ");
		var spoken = new[] { "رُبِّ" };

		var result = _engine.Compare(expected, cursor: 0, spoken);

		result.Evaluations.Should().ContainSingle();
		result.Evaluations[0].Status.Should().Be(WordStatus.Correct);
		result.Evaluations[0].Notes.Should().ContainSingle(n =>
			n.Type == EvaluationNoteType.Tashkeel &&
			n.Message == "Different harakah");
	}

	[Fact]
	public void LettersMatch_RahmanWithAndWithoutDaggerAlefAlef()
	{
		ArabicNormalizer.LettersMatch("ٱلرَّحۡمَٰنِ", "الرَّحْمَنِ").Should().BeTrue();
		ArabicNormalizer.SignificantHarakatSignature("بِسۡمِ")
			.Should().Be(ArabicNormalizer.SignificantHarakatSignature("بِسْمِ"));
	}

	[Fact]
	public void Compare_StartsFromCurrentCursor()
	{
		var expected = CreateExpected("تبارك", "الذي", "بيده", "الملك");
		var spoken = new[] { "بيده", "الملك" };

		var result = _engine.Compare(expected, cursor: 2, spoken);

		result.Evaluations.Should().HaveCount(2);
		result.Evaluations[0].WordIndex.Should().Be(2);
		result.Evaluations[1].WordIndex.Should().Be(3);
		result.NewCursor.Should().Be(4);
	}

	[Fact]
	public void Compare_SkipsAyahNumberMarker_ThenMatchesNextWord()
	{
		// After basmala, DB often has "١" then Al-Fatiha continues.
		var expected = CreateExpected(
			"بِسۡمِ", "ٱللَّهِ", "ٱلرَّحۡمَٰنِ", "ٱلرَّحِيمِ",
			"١",
			"الْحَمْدُ", "لِلَّهِ", "رَبِّ", "الْعَالَمِينَ");

		var spoken = new[] { "الْحَمْدُ", "لِلَّهِ", "رَبِّ", "الْعَالَمِينَ" };

		var result = _engine.Compare(expected, cursor: 4, spoken);

		result.Evaluations.Should().Contain(e => e.WordIndex == 4 && e.ExpectedWord == "١" && e.Status == WordStatus.Correct);
		result.Evaluations.Should().Contain(e => e.WordIndex == 5 && e.Status == WordStatus.Correct && e.SpokenWord == "الْحَمْدُ");
		result.NewCursor.Should().Be(9);
	}

	[Fact]
	public void Compare_CumulativeFinal_SkipsAlreadyMatchedPrefix()
	{
		var expected = CreateExpected(
			"بِسۡمِ", "ٱللَّهِ", "ٱلرَّحۡمَٰنِ", "ٱلرَّحِيمِ",
			"١",
			"الْحَمْدُ", "لِلَّهِ");

		// Python resends full sentence including basmala already matched.
		var spoken = new[]
		{
			"بِسۡمِ", "ٱللَّهِ", "ٱلرَّحۡمَٰنِ", "ٱلرَّحِيمِ",
			"الْحَمْدُ", "لِلَّهِ"
		};

		var result = _engine.Compare(expected, cursor: 4, spoken);

		result.Evaluations.Should().Contain(e => e.WordIndex == 5 && e.SpokenWord == "الْحَمْدُ" && e.Status == WordStatus.Correct);
		result.Evaluations.Should().Contain(e => e.WordIndex == 6 && e.SpokenWord == "لِلَّهِ" && e.Status == WordStatus.Correct);
		result.Evaluations.Should().NotContain(e => e.WordIndex == 0 && e.SpokenWord == "بِسۡمِ");
		result.NewCursor.Should().Be(7);
	}

	[Fact]
	public void Compare_FullBasmalaThenAlhamd_InOneFinal_SkipsMarker()
	{
		var expected = CreateExpected(
			"بِسۡمِ", "ٱللَّهِ", "ٱلرَّحۡمَٰنِ", "ٱلرَّحِيمِ",
			"١",
			"الْحَمْدُ");

		var spoken = new[] { "بِسۡمِ", "ٱللَّهِ", "ٱلرَّحۡمَٰنِ", "ٱلرَّحِيمِ", "الْحَمْدُ" };

		var result = _engine.Compare(expected, cursor: 0, spoken);

		result.Evaluations.Should().Contain(e => e.WordIndex == 4 && e.ExpectedWord == "١");
		result.Evaluations.Should().Contain(e => e.WordIndex == 5 && e.Status == WordStatus.Correct);
		result.NewCursor.Should().Be(6);
	}

	[Fact]
	public void Compare_LookAhead_RealignsWhenSpokenMatchesLaterExpected()
	{
		// Cursor stuck on يوم after a bad ASR segment; user correctly says إياك.
		var expected = CreateExpected(
			"يَوْمِ", "ٱلدِّينِ", "٤", "إِيَّاكَ", "نَعْبُدُ");
		var spoken = new[] { "إِيَّاكَ", "نَعْبُدُ" };

		var result = _engine.Compare(expected, cursor: 0, spoken);

		result.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Missing);
		result.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Missing);
		result.Evaluations.Should().Contain(e => e.WordIndex == 3 && e.Status == WordStatus.Correct && e.SpokenWord == "إِيَّاكَ");
		result.Evaluations.Should().Contain(e => e.WordIndex == 4 && e.Status == WordStatus.Correct && e.SpokenWord == "نَعْبُدُ");
		result.NewCursor.Should().Be(5);
	}

	private static List<SessionWord> CreateExpected(params string[] words) =>
		words
			.Select((text, index) => new SessionWord
			{
				GlobalIndex = index,
				SurahNumber = 1,
				AyahNumber = 1,
				WordNumber = index + 1,
				Text = text
			})
			.ToList();
}
