using System.Diagnostics;
using FluentAssertions;
using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;
using Hafizun.Features.Recitation.Models;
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
		r.Evaluations.Should().Contain(e => e.WordIndex == 3 && e.Status == WordStatus.Wrong);
		r.Evaluations.Should().Contain(e => e.WordIndex == 4 && e.Status == WordStatus.Correct);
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
	public void CompareNextWord_Lillah_DoesNotMatch_Allah()
	{
		var expected = CreateExpected("ٱللَّهِ");
		var r = _engine.CompareNextWord(expected, 0, "لِلَّهِ");
		r.Evaluations[0].Status.Should().Be(WordStatus.Wrong);
	}

	[Fact]
	public void CompareNextWord_SpokenOvershoot_Malikin_IsCorrectSoft()
	{
		var expected = CreateExpected("مَالِكِ");
		var r = _engine.CompareNextWord(expected, 0, "مَالِكِينَ");
		r.Evaluations[0].Status.Should().Be(WordStatus.Correct);
	}

	[Fact]
	public void CompareNextWord_SpokenTruncation_Huwa_IsCorrectSoft()
	{
		var expected = CreateExpected("وَهُوَ");
		var r = _engine.CompareNextWord(expected, 0, "وَهُ");
		r.Evaluations[0].Status.Should().Be(WordStatus.Correct);
	}

	[Fact]
	public void CompareNextWord_AlDropSirat_StaysOnCurrent_NotSkipAhead()
	{
		var expected = CreateExpected("ٱلصِّرَٰطَ", "ٱلۡمُسۡتَقِيمَ", "صِرَٰطَ");
		var r = _engine.CompareNextWord(expected, 0, "صراط");
		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().NotContain(e => e.WordIndex == 0 && e.Status == WordStatus.Missing);
		r.NewCursor.Should().Be(1);
	}

	[Fact]
	public void Compare_FullGoodMulkAyah3_ZeroMissing()
	{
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
		r.Evaluations.Should().Contain(e => e.WordIndex == 12 && e.Status == WordStatus.Correct);
		r.NewCursor.Should().Be(13);
	}

	[Fact]
	public void Compare_CommonWordTrap_DoesNotMissingWhenWordStillInSpoken()
	{
		var expected = CreateExpected("هَلۡ", "تَرَىٰ", "مِن", "فُطُورٖ");
		var spoken = new[] { "هَلْ", "مِنْ", "تَرَى", "مِنْ", "فُتُورٍ" };

		var r = _engine.Compare(expected, 0, spoken);

		r.Evaluations.Should().NotContain(e => e.WordIndex == 1 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
	}

	[Fact]
	public void Compare_TrueSkip_AbsentWords_StillMissing()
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
	public void CompareNextWord_UthmaniSamawat_AsrSamawat_IsCorrect()
	{
		var expected = CreateExpected("سَمَٰوَٰتٖ");
		var r = _engine.CompareNextWord(expected, 0, "سماوات");
		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().NotContain(e => e.Status == WordStatus.Missing);
	}

	[Fact]
	public void CompareNextWord_UthmaniSamawat_AsrSamawatShort_IsCorrect()
	{
		var expected = CreateExpected("سَمَٰوَٰتٖ");
		var r = _engine.CompareNextWord(expected, 0, "سموات");
		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().NotContain(e => e.Status == WordStatus.Missing);
	}

	[Fact]
	public void Compare_FullMulkAyah3_IncludingSamawatTibaqaFutur_ZeroMissing()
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
	public void Compare_FullMulkAyah3_AsrSamawatWithoutMaddahAlef_StillCorrect()
	{
		var expected = CreateExpected(
			"ٱلَّذِي", "خَلَقَ", "سَبۡعَ", "سَمَٰوَٰتٖ", "طِبَاقٗا");
		var spoken = new[] { "الذي", "خلق", "سبع", "سموات", "طباقا" };

		var r = _engine.Compare(expected, 0, spoken);

		r.Evaluations.Should().NotContain(e => e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 3 && e.Status == WordStatus.Correct);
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
	public void Compare_MulkAyah5Tail_AdhabAlSair_BothCorrect()
	{
		var expected = CreateExpected(
			"وَجَعَلۡنَٰهَا", "رُجُومٗا", "لِّلشَّيَٰطِينِ",
			"وَأَعۡتَدۡنَا", "لَهُمۡ", "عَذَابَ", "ٱلسَّعِيرِ");
		var spoken = new[]
		{
			"وجعلناها", "رجوما", "للشياطين",
			"وأعتدنا", "لهم", "عذاب", "السعير"
		};

		var r = _engine.Compare(expected, 0, spoken);

		r.Evaluations.Should().NotContain(e => e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 5 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 6 && e.Status == WordStatus.Correct);
		r.NewCursor.Should().Be(7);
	}

	[Fact]
	public void Compare_TrueSkip_AyahEndWordsAbsent_LaterDistinctive_StillMissing()
	{
		var expected = CreateExpected(
			"سَبۡعَ", "سماوات", "طباقا", "مَا", "تَرَىٰ", "فَٱرۡجِعِ", "ٱلۡبَصَرَ");
		var spoken = new[] { "سبع", "فارجع", "البصر" };

		var r = _engine.Compare(expected, 0, spoken);

		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 2 && e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 5 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 6 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().NotContain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().NotContain(e => e.WordIndex == 2 && e.Status == WordStatus.Correct);
	}

	[Fact]
	public void Compare_Occupancy_TibaqaInSpoken_PlusLaterAyahStart_NotMissing()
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
	public void Compare_WideWindowHeal_TokenAfterLaterMatch_NotMissing()
	{
		var expected = CreateExpected("طِبَاقٗا", "مَا", "فَٱرۡجِعِ", "ٱلۡبَصَرَ");
		var spoken = new[] { "فارجع", "البصر", "طباقا" };

		var r = _engine.Compare(expected, 0, spoken);

		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 2 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 3 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().NotContain(e => e.WordIndex == 0 && e.Status == WordStatus.Missing);
	}

	[Fact]
	public void Compare_DpTie_SpokenWordsPresent_AreNotMissing()
	{
		var expected = CreateExpected("هَلۡ", "تَرَىٰ", "مِن", "فُطُورٖ", "ثُمَّ");
		var spoken = new[] { "هل", "من", "ترى", "من", "فطور", "ثم" };

		var r = _engine.Compare(expected, 0, spoken);

		r.Evaluations.Should().NotContain(e => e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 3 && e.Status == WordStatus.Correct);
	}

	[Fact]
	public void CompareNextWord_SimilarWordHold_DoesNotSkip()
	{
		var expected = CreateExpected("ٱلرَّحۡمَٰنِ", "ٱلرَّحِيمِ", "ٱلۡحَمۡدُ");
		var r = _engine.CompareNextWord(expected, 0, "الرَّحِيمِ");

		r.Evaluations.Should().NotContain(e => e.Status == WordStatus.Missing);
		r.Evaluations.Should().Contain(e => e.WordIndex == 0);
		r.Evaluations.Should().NotContain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
	}

	[Fact]
	public void Compare_SkipsAyahMarker()
	{
		var expected = CreateExpected("تبارك", "١", "الذي");
		var r = _engine.Compare(expected, 0, ["تبارك", "الذي"]);
		r.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.WordIndex == 2 && e.Status == WordStatus.Correct);
		r.NewCursor.Should().Be(3);
	}

	[Fact]
	public void Align_SkipOneAyah_MissingThenCorrect()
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
			e.Notes.Any(n => n.Message == MonotonicTranscriptAligner.RepeatedAyahNote));
		r.NewCursor.Should().Be(2);
	}

	[Fact]
	public void OnLockedWord_CumulativeStableText_EmitsDeltaOnly()
	{
		var expected = CreateExpected("بسم", "الله", "الرحمن");
		var first = _engine.OnLockedWord(expected, 0, Lock("بسم", 0, "بسم"));
		first.Evaluations.Should().ContainSingle(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);

		var statuses = first.Evaluations.ToDictionary(e => e.WordIndex, e => e.Status);
		var second = _engine.OnLockedWord(
			expected,
			first.NewCursor,
			Lock("الله", 1, "بسم الله"),
			statuses,
			previousLockedLine: "بسم");
		second.Evaluations.Should().NotContain(e => e.WordIndex == 0);
		second.Evaluations.Should().Contain(e => e.WordIndex == 1 && e.Status == WordStatus.Correct);
	}

	[Fact]
	public void OnLockedWord_MonotonicAppend_DoesNotRescorePrefix()
	{
		var expected = CreateExpected("تبارك", "الذي", "بيده", "الملك");
		var first = _engine.OnLockedWord(expected, 0, Lock("تبارك", 0, "تبارك"), previousLockedLine: "");
		var statuses = first.Evaluations.ToDictionary(e => e.WordIndex, e => e.Status);

		var second = _engine.OnLockedWord(
			expected,
			first.NewCursor,
			Lock("الذي", 1, "تبارك الذي"),
			statuses,
			previousLockedLine: "تبارك");

		second.Evaluations.Should().ContainSingle();
		second.Evaluations[0].WordIndex.Should().Be(1);
		second.Evaluations[0].Status.Should().Be(WordStatus.Correct);
		second.NewCursor.Should().Be(2);
	}

	[Fact]
	public void Compare_MultiTokenImlaei_BothTokens_IsCorrect()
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
	public void CompareNextWord_ExtraSpokenAfterEnd_IsExtra()
	{
		var expected = CreateExpected("تبارك");
		var r = _engine.Compare(expected, 0, ["تبارك", "زيادة"]);
		r.Evaluations.Should().Contain(e => e.WordIndex == 0 && e.Status == WordStatus.Correct);
		r.Evaluations.Should().Contain(e => e.Status == WordStatus.Extra && e.SpokenWord == "زيادة");
		r.NewCursor.Should().Be(1);
	}

	[Fact]
	public void CompareNextWord_Evaluations_AreSorted_WithMessages()
	{
		var expected = CreateExpected("أ", "ب", "ج");
		var r = _engine.Compare(expected, 0, ["أ", "ب", "ج"]);
		r.Evaluations.Select(e => e.WordIndex).Should().BeInAscendingOrder();
		r.Evaluations.Should().OnlyContain(e => !string.IsNullOrWhiteSpace(e.Message));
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

		// Warm JIT / allocator before measuring.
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
				prior[e.WordIndex] = e.Status;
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
