using FluentAssertions;
using Hafizun.Features.Recitation.Services;

namespace Hafizun.Tests.Recitation;

public class ArabicNormalizerTests
{
	[Theory]
	[InlineData("الْمُلْكُ", "الملك")]
	[InlineData("الْمَلِكُ", "الملك")]
	[InlineData("الملك", "الملك")]
	public void Normalize_StripsTashkeel(string input, string expected)
	{
		ArabicNormalizer.Normalize(input).Should().Be(expected);
	}

	[Theory]
	[InlineData("آدم", "ادم")]
	[InlineData("أحمد", "احمد")]
	[InlineData("إبراهيم", "ابراهيم")]
	[InlineData("ٱلله", "الله")]
	public void Normalize_UnifiesAlefVariants(string input, string expected)
	{
		ArabicNormalizer.Normalize(input).Should().Be(expected);
	}

	[Fact]
	public void Normalize_StripsTatweel()
	{
		ArabicNormalizer.Normalize("الـملك").Should().Be("الملك");
	}

	[Fact]
	public void Normalize_MapsTaaMarbutaAndAlefMaqsura()
	{
		ArabicNormalizer.Normalize("صلاة").Should().Be("صلاه");
		ArabicNormalizer.Normalize("على").Should().Be("علي");
	}

	[Fact]
	public void HasTashkeel_DetectsDiacritics()
	{
		ArabicNormalizer.HasTashkeel("الْمُلْكُ").Should().BeTrue();
		ArabicNormalizer.HasTashkeel("الملك").Should().BeFalse();
	}

	[Fact]
	public void Normalize_HandlesNullAndEmpty()
	{
		ArabicNormalizer.Normalize(null).Should().BeEmpty();
		ArabicNormalizer.Normalize("").Should().BeEmpty();
	}

	[Fact]
	public void Normalize_DaggerAlefBecomesAlef()
	{
		ArabicNormalizer.Normalize("ٱلۡعَٰلَمِينَ").Should().Be("العالمين");
		ArabicNormalizer.Normalize("الْعَالَمِينَ").Should().Be("العالمين");
		// ٰ on ى is a mark only — must not become عليا
		ArabicNormalizer.Normalize("عَلَىٰ").Should().Be("علي");
		ArabicNormalizer.Normalize("على").Should().Be("علي");
	}

	[Theory]
	[InlineData("١")]
	[InlineData("٢")]
	[InlineData("1")]
	[InlineData("12")]
	public void IsNonRecitableMarker_DetectsAyahNumbers(string text)
	{
		ArabicNormalizer.IsNonRecitableMarker(text).Should().BeTrue();
	}

	[Theory]
	[InlineData("الحمد")]
	[InlineData("بِسۡمِ")]
	[InlineData("ٱللَّهِ")]
	public void IsNonRecitableMarker_RejectsRealWords(string text)
	{
		ArabicNormalizer.IsNonRecitableMarker(text).Should().BeFalse();
	}
}
