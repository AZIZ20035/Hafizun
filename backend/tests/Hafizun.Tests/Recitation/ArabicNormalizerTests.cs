using FluentAssertions;
using Hafizun.Features.Recitation.Services;

namespace Hafizun.Tests.Recitation;

public class ArabicNormalizerTests
{
	[Theory]
	[InlineData("الْمُلْكُ", "الملك")]
	[InlineData("الْمَلِكُ", "الملك")]
	public void Normalize_StripsTashkeel(string input, string expected)
	{
		ArabicNormalizer.Normalize(input).Should().Be(expected);
	}

	[Theory]
	[InlineData("آدم", "ادم")]
	[InlineData("أحمد", "احمد")]
	[InlineData("ٱلله", "الله")]
	public void Normalize_UnifiesAlefVariants(string input, string expected)
	{
		ArabicNormalizer.Normalize(input).Should().Be(expected);
	}

	[Fact]
	public void Normalize_MapsTaaMarbutaAndAlefMaqsura()
	{
		ArabicNormalizer.Normalize("صلاة").Should().Be("صلاه");
		ArabicNormalizer.Normalize("على").Should().Be("علي");
	}

	[Fact]
	public void Normalize_DaggerAlef()
	{
		ArabicNormalizer.Normalize("ٱلۡعَٰلَمِينَ").Should().Be("العالمين");
		ArabicNormalizer.Normalize("عَلَىٰ").Should().Be("علي");
	}

	[Fact]
	public void LettersMatch_WalLayl_MushafVsAsr()
	{
		// Surah Ad-Duha: mushaf shadda form vs ASR doubled-lam form
		ArabicNormalizer.LettersMatch("وَٱلَّيۡلِ", "وَاللَّيْلِ").Should().BeTrue();
		ArabicNormalizer.Normalize("وَٱلَّيۡلِ").Should().Be(ArabicNormalizer.Normalize("وَاللَّيْلِ"));
	}

	[Fact]
	public void LettersMatch_AdDuha()
	{
		ArabicNormalizer.LettersMatch("وَٱلضُّحَىٰ", "وَالضُّحَى").Should().BeTrue();
	}

	[Theory]
	[InlineData("إِيَّاكَ", "وَإِيَّاكَ")]
	[InlineData("ٱلصِّرَٰطَ", "صِرَاطَ")]
	[InlineData("صِرَاطَ", "سِرَاطَ")]
	public void MatchLetters_Soft(string expected, string spoken)
	{
		var r = ArabicNormalizer.MatchLetters(expected, spoken);
		r.IsMatch.Should().BeTrue();
		r.IsSoft.Should().BeTrue();
	}

	[Theory]
	[InlineData("لِلَّهِ", "ٱللَّهِ")]
	[InlineData("الملك", "المالك")]
	[InlineData("ٱللَّهِ", "اله")]
	[InlineData("ٱللَّهِ", "له")]
	[InlineData("ٱلَّذِي", "ذي")]
	public void MatchLetters_DoesNotSoftMatchDifferentWords(string expected, string spoken)
	{
		ArabicNormalizer.MatchLetters(expected, spoken).IsMatch.Should().BeFalse();
	}

	[Fact]
	public void MatchLetters_Rahman_IsExactNotSoft()
	{
		var r = ArabicNormalizer.MatchLetters("ٱلرَّحۡمَٰنِ", "الرَّحْمَنِ");
		r.IsMatch.Should().BeTrue();
		r.IsSoft.Should().BeFalse();
	}

	[Fact]
	public void LettersMatchExact_RejectsSoftOnlyPairs()
	{
		ArabicNormalizer.LettersMatchExact("إِيَّاكَ", "وَإِيَّاكَ").Should().BeFalse();
		ArabicNormalizer.LettersMatch("إِيَّاكَ", "وَإِيَّاكَ").Should().BeTrue();
	}

	[Theory]
	[InlineData("١")]
	[InlineData("٢")]
	public void IsNonRecitableMarker_Digits(string text)
	{
		ArabicNormalizer.IsNonRecitableMarker(text).Should().BeTrue();
	}

	[Fact]
	public void IsNonRecitableMarker_RejectsWordsAndBlanks()
	{
		ArabicNormalizer.IsNonRecitableMarker("الحمد").Should().BeFalse();
		ArabicNormalizer.IsNonRecitableMarker("").Should().BeFalse();
		ArabicNormalizer.IsNonRecitableMarker("   ").Should().BeFalse();
		ArabicNormalizer.IsNonRecitableMarker(null).Should().BeFalse();
	}
}
