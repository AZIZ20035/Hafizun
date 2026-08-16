using FluentAssertions;
using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;
using Hafizun.Features.Recitation.Services;

namespace Hafizun.Tests.Recitation;

public class AccuracyCalculationTests
{
	private static bool IsNonRecitable(SessionWord word) =>
		string.IsNullOrWhiteSpace(word.Text)
		|| ArabicNormalizer.IsNonRecitableMarker(word.Text)
		|| ArabicNormalizer.IsNonRecitableMarker(word.ImlaeiText);

	[Fact]
	public void CalculateAccuracy_ExcludesEndAyahMarkersFromTotalWords()
	{
		// Arrange: 4 real words + 1 end-ayah marker "١"
		var words = new List<SessionWord>
		{
			new() { GlobalIndex = 0, Text = "بِسْمِ", ImlaeiText = "بسم" },
			new() { GlobalIndex = 1, Text = "اللَّهِ", ImlaeiText = "الله" },
			new() { GlobalIndex = 2, Text = "الرَّحْمَٰنِ", ImlaeiText = "الرحمن" },
			new() { GlobalIndex = 3, Text = "الرَّحِيمِ", ImlaeiText = "الرحيم" },
			new() { GlobalIndex = 4, Text = "١", ImlaeiText = "١" } // Ayah marker
		};

		var wordStatuses = new Dictionary<int, WordStatus>
		{
			[0] = WordStatus.Correct,
			[1] = WordStatus.Correct,
			[2] = WordStatus.Correct,
			[3] = WordStatus.Correct,
			[4] = WordStatus.Correct // Marker was marked Correct by aligner skip
		};

		// Act
		int totalWords = 0;
		int correctWords = 0;
		int mistakeCount = 0;

		foreach (var word in words)
		{
			if (IsNonRecitable(word))
				continue;

			totalWords++;
			if (wordStatuses.TryGetValue(word.GlobalIndex, out var status) && status == WordStatus.Correct)
				correctWords++;
			else if (status is WordStatus.Wrong or WordStatus.Missing or WordStatus.Extra)
				mistakeCount++;
		}

		double accuracy = totalWords > 0 ? Math.Round((double)correctWords / totalWords * 100, 2) : 0;

		// Assert: Total recitable words must be 4, NOT 5!
		totalWords.Should().Be(4);
		correctWords.Should().Be(4);
		mistakeCount.Should().Be(0);
		accuracy.Should().Be(100.0);
	}

	[Fact]
	public void CalculateAccuracy_WithMistakes_CalculatesCorrectPercentageWithoutMarkers()
	{
		// Arrange: 4 real words + 1 end-ayah marker
		// 3 correct, 1 wrong
		var words = new List<SessionWord>
		{
			new() { GlobalIndex = 0, Text = "بِسْمِ", ImlaeiText = "بسم" },
			new() { GlobalIndex = 1, Text = "اللَّهِ", ImlaeiText = "الله" },
			new() { GlobalIndex = 2, Text = "الرَّحْمَٰنِ", ImlaeiText = "الرحمن" },
			new() { GlobalIndex = 3, Text = "الرَّحِيمِ", ImlaeiText = "الرحيم" },
			new() { GlobalIndex = 4, Text = "١", ImlaeiText = "١" }
		};

		var wordStatuses = new Dictionary<int, WordStatus>
		{
			[0] = WordStatus.Correct,
			[1] = WordStatus.Correct,
			[2] = WordStatus.Wrong,
			[3] = WordStatus.Correct,
			[4] = WordStatus.Correct
		};

		// Act
		int totalWords = 0;
		int correctWords = 0;
		int mistakeCount = 0;

		foreach (var word in words)
		{
			if (IsNonRecitable(word))
				continue;

			totalWords++;
			if (wordStatuses.TryGetValue(word.GlobalIndex, out var status) && status == WordStatus.Correct)
				correctWords++;
			else if (status is WordStatus.Wrong or WordStatus.Missing or WordStatus.Extra)
				mistakeCount++;
		}

		double accuracy = totalWords > 0 ? Math.Round((double)correctWords / totalWords * 100, 2) : 0;

		// Assert: 3 out of 4 = 75% (if marker was included, it would have been 4/5 = 80%)
		totalWords.Should().Be(4);
		correctWords.Should().Be(3);
		mistakeCount.Should().Be(1);
		accuracy.Should().Be(75.0);
	}

	[Theory]
	[InlineData("١")]
	[InlineData("٢")]
	[InlineData("۝")]
	[InlineData("١۝")]
	[InlineData("۞")]
	[InlineData("۩")]
	[InlineData("   ")]
	[InlineData("")]
	public void IsNonRecitable_IdentifiesMarkersAndEmptyWords(string text)
	{
		var word = new SessionWord { Text = text, ImlaeiText = text };
		IsNonRecitable(word).Should().BeTrue();
	}

	[Fact]
	public void IsNonRecitable_NullWord_ReturnsTrue()
	{
		var word = new SessionWord { Text = null!, ImlaeiText = null! };
		IsNonRecitable(word).Should().BeTrue();
	}

	[Theory]
	[InlineData("الْحَمْدُ")]
	[InlineData("لِلَّهِ")]
	[InlineData("رَبِّ")]
	[InlineData("الْعَالَمِينَ")]
	[InlineData("إِيَّاكَ")]
	public void IsNonRecitable_RejectsActualQuranWords(string text)
	{
		var word = new SessionWord { Text = text, ImlaeiText = text };
		IsNonRecitable(word).Should().BeFalse();
	}
}
