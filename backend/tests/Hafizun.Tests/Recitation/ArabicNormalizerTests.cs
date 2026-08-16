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
	public void Normalize_KeepsTaaMarbutaAndAlefMaqsura_Exact()
	{
		// Exact normalize does not map ة/ى (avoids hiding real mistakes). Soft path may unify.
		ArabicNormalizer.Normalize("صلاة").Should().Be("صلاة");
		ArabicNormalizer.Normalize("على").Should().Be("على");
	}

	[Fact]
	public void MatchLetters_Soft_UnifiesTaaMarbutaAndAlefMaqsura()
	{
		ArabicNormalizer.LettersMatch("صلاة", "صلاه").Should().BeTrue();
		ArabicNormalizer.LettersMatch("على", "علي").Should().BeTrue();
	}

	[Fact]
	public void Normalize_DaggerAlef()
	{
		ArabicNormalizer.Normalize("ٱلۡعَٰلَمِينَ").Should().Be("العالمين");
		// dagger alef after alef maqsura: ى stays (exact); soft may map ى→ي
		ArabicNormalizer.Normalize("عَلَىٰ").Should().Be("على");
	}

	[Fact]
	public void LettersMatch_Samawat_MushafDaggerVsAsrImlaei()
	{
		ArabicNormalizer.LettersMatch("سَمَٰوَٰتٖ", "سماوات").Should().BeTrue();
		ArabicNormalizer.LettersMatch("سَمَٰوَٰتٖ", "سموات").Should().BeTrue();
	}

	[Fact]
	public void LettersMatch_Shayateen_DaggerAfterYeh()
	{
		ArabicNormalizer.LettersMatch("لِّلشَّيَٰطِينِ", "للشياطين").Should().BeTrue();
		ArabicNormalizer.LettersMatch("ٱلشَّيَٰطِينِ", "الشياطين").Should().BeTrue();
	}

	[Fact]
	public void LettersMatch_Tibaqa_GapRepairVariants()
	{
		// Mulk: طباقا vs diacritic / tanween ASR forms must not permanently miss.
		ArabicNormalizer.LettersMatch("طِبَاقًا", "طِبَاقا").Should().BeTrue();
		ArabicNormalizer.LettersMatch("طِبَاقًا", "طباقا").Should().BeTrue();
		ArabicNormalizer.Normalize("طِبَاقا").Should().Be(ArabicNormalizer.Normalize("طباقا"));
	}

	[Fact]
	public void LettersMatch_Soft_TaTahConfusion_Futur()
	{
		ArabicNormalizer.LettersMatch("فُطُورٖ", "فُتُورٍ").Should().BeTrue();
		ArabicNormalizer.LettersMatch("فطور", "فتور").Should().BeTrue();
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
	public void MatchLetters_Soft_BoundaryExtraLetters()
	{
		ArabicNormalizer.LettersMatch("خلق", "خلقا").Should().BeTrue();
		ArabicNormalizer.LettersMatch("تبارك", "تباركا").Should().BeTrue();
	}

	[Fact]
	public void MatchLetters_Soft_HamzaOnLine()
	{
		ArabicNormalizer.LettersMatch("بدء", "بدا").Should().BeTrue();
		ArabicNormalizer.LettersMatch("سؤال", "سوال").Should().BeTrue();
	}

	[Fact]
	public void MatchLetters_Soft_SameLengthSingleSubstitution()
	{
		// ASR one-letter slip on a longer stem → soft Correct, not Wrong.
		var r = ArabicNormalizer.MatchLetters("تبارك", "تبارق");
		r.IsMatch.Should().BeTrue();
		r.IsSoft.Should().BeTrue();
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
