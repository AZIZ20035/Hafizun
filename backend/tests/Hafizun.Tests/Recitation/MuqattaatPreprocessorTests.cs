using FluentAssertions;
using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;
using Hafizun.Features.Recitation.Models;
using Hafizun.Features.Recitation.Services;

namespace Hafizun.Tests.Recitation;

public class MuqattaatPreprocessorTests
{
	private readonly WordComparisonEngine _engine = new();

	[Fact]
	public void Compare_Muqattaat_AlreadySeparate_NoChangeNeeded()
	{
		var expected = CreateSurahWords(2, (1, "الم"), (1, "ذلك"), (1, "الكتاب"));
		var r = _engine.Compare(expected, 0, ["الم", "ذلك"]);

		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
		r.NewCursor.Should().Be(2);
	}

	[Fact]
	public void Compare_Muqattaat_MergedWithNextWord_SplitsAndScoresCorrect()
	{
		var expected = CreateSurahWords(2, (1, "الم"), (1, "ذلك"), (1, "الكتاب"));
		var r = _engine.Compare(expected, 0, ["المذلك"]);

		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
		r.NewCursor.Should().Be(2);
	}

	[Fact]
	public void Compare_Muqattaat_GarbledMerge_SplitsWhenRemainderValidates()
	{
		var expected = CreateSurahWords(2, (1, "الم"), (1, "ذلك"));
		var r = _engine.Compare(expected, 0, ["الامذلك"]);

		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
	}

	[Fact]
	public void Compare_Muqattaat_MaryamLongForm_MergesSplit()
	{
		var expected = CreateSurahWords(19, (1, "كهيعص"), (1, "ذكر"));
		var r = _engine.Compare(expected, 0, ["كهيعصذكر"]);

		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
	}

	[Fact]
	public void Compare_Muqattaat_ShuraDouble_MergesBothLetters()
	{
		var expected = CreateSurahWords(42, (1, "حم"), (1, "عسق"), (1, "اعبدوا"));
		var r = _engine.Compare(expected, 0, ["حمعسق"]);

		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
		r.NewCursor.Should().Be(2);
	}

	[Fact]
	public void Compare_Muqattaat_ShuraTripleMerge_SplitsSequential()
	{
		var expected = CreateSurahWords(42, (1, "حم"), (1, "عسق"), (1, "اعبدوا"));
		var r = _engine.Compare(expected, 0, ["حمعسقاعبدوا"]);

		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 2 && e.Status == WordStatus.Correct);
	}

	[Fact]
	public void Compare_NonMuqattaatSurah_DoesNotSplitMergedAlWord()
	{
		// Fatiha: ال should not be split from the following word by muqatta'at logic.
		var expected = CreateSurahWords(1, (1, "الحمد"), (1, "لله"));
		var r = _engine.Compare(expected, 0, ["الحمدلله"]);

		r.Evaluations.Should().NotContain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
	}

	[Fact]
	public void Compare_Muqattaat_SessionStartsAyahTwo_PreprocessorInactive()
	{
		var expected = CreateSurahWords(2, (2, "ذلك"), (2, "الكتاب"));
		var r = _engine.Compare(expected, 0, ["ذلكالكتاب"]);

		r.Evaluations.Should().NotContain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
	}

	[Fact]
	public void Compare_Muqattaat_LetterNameAlLam_IsCorrect()
	{
		var expected = CreateSurahWords(2, (1, "الٓمٓ"), (1, "ذلك"));
		var r = _engine.Compare(expected, 0, ["اللام"]);

		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.NewCursor.Should().BeGreaterThanOrEqualTo(1);
	}

	[Fact]
	public void Compare_Muqattaat_LetterNamesAlifLamMeem_IsCorrect()
	{
		var expected = CreateSurahWords(2, (1, "الم"), (1, "ذلك"));
		var r = _engine.Compare(expected, 0, ["ألف", "لام", "ميم", "ذلك"]);

		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
		r.NewCursor.Should().Be(2);
	}

	[Fact]
	public void Compare_Muqattaat_ConcatenatedLetterNames_IsCorrect()
	{
		var expected = CreateSurahWords(2, (1, "الم"), (1, "ذلك"));
		var r = _engine.Compare(expected, 0, ["ألفلامميم"]);

		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
	}

	[Fact]
	public void Compare_Muqattaat_LetterNameMergedWithNext_Splits()
	{
		var expected = CreateSurahWords(2, (1, "الم"), (1, "ذلك"));
		var r = _engine.Compare(expected, 0, ["اللامذلك"]);

		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
	}

	[Fact]
	public void Compare_Muqattaat_HaMeem_LetterNames_IsCorrect()
	{
		var expected = CreateSurahWords(40, (1, "حم"), (1, "تنزيل"));
		var r = _engine.Compare(expected, 0, ["حا", "ميم"]);

		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
	}

	[Fact]
	public void Compare_Muqattaat_YaSeen_LetterNames_IsCorrect()
	{
		var expected = CreateSurahWords(36, (1, "يس"), (1, "والقرآن"));
		var r = _engine.Compare(expected, 0, ["يا", "سين"]);

		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
	}

	[Fact]
	public void OnLockedWord_Muqattaat_FirstLockMergedToken_ScoresBothCorrect()
	{
		var expected = CreateSurahWords(2, (1, "الم"), (1, "ذلك"), (1, "الكتاب"));
		var r = _engine.OnLockedWord(
			expected,
			0,
			new LockedSpokenWord
			{
				WordIndex = 0,
				Words = ["المذلك"],
				StableText = "المذلك"
			});

		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
		r.NewCursor.Should().Be(2);
	}

	private static List<SessionWord> CreateSurahWords(int surah, params (int Ayah, string Text)[] words) =>
		words
			.Select((w, index) => new SessionWord
			{
				GlobalIndex = index,
				SurahNumber = surah,
				AyahNumber = w.Ayah,
				WordNumber = index + 1,
				Text = w.Text,
				ImlaeiText = w.Text,
				NormalizedText = ArabicNormalizer.Normalize(w.Text)
			})
			.ToList();
}
