using FluentAssertions;
using Hafizun.Features.Recitation.Asr;
using Hafizun.Features.Recitation.Services;

namespace Hafizun.Tests.Recitation;

public class LockedSpokenWordAdapterTests
{
	[Fact]
	public void TryAccept_WordStable_Succeeds()
	{
		var ev = WordStable(text: "الرَّحْمَٰنِ", index: 2, stable: "بِسْمِ اللَّهِ الرَّحْمَٰنِ", chunk: true);

		var ok = LockedSpokenWordAdapter.TryAccept(ev, lastAcceptedWordIndex: 1, previousLockedLine: "بِسْمِ اللَّهِ", out var spoken);

		ok.Should().BeTrue();
		spoken!.Words.Should().Contain("الرَّحْمَٰنِ");
		spoken.WordIndex.Should().Be(2);
		spoken.StableText.Should().Be("بِسْمِ اللَّهِ الرَّحْمَٰنِ");
		spoken.FromPhraseChunk.Should().BeTrue();
	}

	[Fact]
	public void TryAccept_RejectsPartialType()
	{
		var ev = new AsrServerEvent
		{
			Type = "partial",
			Text = "بِسْمِ",
			WordIndex = 0,
			StableText = "بِسْمِ",
			Incremental = true,
			UtteranceComplete = false
		};

		LockedSpokenWordAdapter.TryAccept(ev, -1, "", out _).Should().BeFalse();
	}

	[Fact]
	public void TryAccept_RejectsUtteranceComplete()
	{
		var ev = new AsrServerEvent
		{
			Type = "final",
			Text = "بِسْمِ اللَّهِ",
			Reason = "silence_endpoint",
			UtteranceComplete = true,
			WordIndex = 0,
			StableText = "بِسْمِ اللَّهِ"
		};

		LockedSpokenWordAdapter.TryAccept(ev, -1, "", out _).Should().BeFalse();
	}

	[Fact]
	public void TryAccept_RejectsDuplicateStableText()
	{
		var ev = WordStable("اللَّهِ", 1, "بِسْمِ اللَّهِ");

		LockedSpokenWordAdapter.TryAccept(ev, lastAcceptedWordIndex: 1, previousLockedLine: "بِسْمِ اللَّهِ", out _)
			.Should().BeFalse();
	}

	[Fact]
	public void TryAccept_AcceptsWhenStableGrew_EvenIfWordIndexStale()
	{
		// Gap-repair / scroll: stable_text grew but word_index may repeat or lag.
		var ev = WordStable("طِبَاقا", index: 1, stable: "تَبَارَكَ الَّذِي طِبَاقا");

		var ok = LockedSpokenWordAdapter.TryAccept(
			ev,
			lastAcceptedWordIndex: 1,
			previousLockedLine: "تَبَارَكَ الَّذِي",
			out var spoken);

		ok.Should().BeTrue();
		spoken!.Words.Should().Equal("طِبَاقا");
		spoken.StableText.Should().Be("تَبَارَكَ الَّذِي طِبَاقا");
	}

	[Fact]
	public void TryAccept_RejectsShrinkingStableText()
	{
		var ev = WordStable("بِسْمِ", 0, "بِسْمِ");

		LockedSpokenWordAdapter.TryAccept(
				ev,
				lastAcceptedWordIndex: -1,
				previousLockedLine: "بِسْمِ اللَّهِ الرَّحْمَٰنِ",
				out _)
			.Should().BeFalse();
	}

	[Fact]
	public void TryAccept_CatchUp_MultipleNewWordsFromStableText()
	{
		// stable_text is source of truth — advance all newly appeared locked words.
		var ev = WordStable("الرَّحِيمِ", 3, "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ");

		var ok = LockedSpokenWordAdapter.TryAccept(ev, 0, "بِسْمِ", out var spoken);

		ok.Should().BeTrue();
		spoken!.Words.Should().Equal("اللَّهِ", "الرَّحْمَٰنِ", "الرَّحِيمِ");
		spoken.StableText.Should().Be("بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ");
		spoken.FromPhraseChunk.Should().BeTrue();
	}

	[Fact]
	public void TryAccept_MultiWordText_UsesStableTextGrowth()
	{
		var ev = WordStable("اللَّهِ الرَّحْمَٰنِ", 1, "بِسْمِ اللَّهِ الرَّحْمَٰنِ");

		var ok = LockedSpokenWordAdapter.TryAccept(ev, 0, "بِسْمِ", out var spoken);

		ok.Should().BeTrue();
		spoken!.Words.Should().Equal("اللَّهِ", "الرَّحْمَٰنِ");
		spoken.WordIndex.Should().Be(1);
	}

	[Fact]
	public void TryAccept_MissingStableText_SynthesizesFromPrevious()
	{
		var ev = new AsrServerEvent
		{
			Type = "final",
			Text = "اللَّهِ",
			Reason = "word_stable",
			Incremental = true,
			UtteranceComplete = false,
			WordIndex = 1,
			StableText = null,
			Stable = null
		};

		var ok = LockedSpokenWordAdapter.TryAccept(ev, 0, "بِسْمِ", out var spoken);

		ok.Should().BeTrue();
		spoken!.Words[0].Should().Be("اللَّهِ");
		spoken.StableText.Should().Be("بِسْمِ اللَّهِ");
	}

	[Fact]
	public void TryAccept_RejectsRepeat()
	{
		var ev = WordStable("بِسْمِ", 0, "بِسْمِ");
		ev = new AsrServerEvent
		{
			Type = ev.Type,
			Text = ev.Text,
			Reason = ev.Reason,
			Incremental = ev.Incremental,
			UtteranceComplete = false,
			WordIndex = ev.WordIndex,
			StableText = ev.StableText,
			Repeat = true
		};

		LockedSpokenWordAdapter.TryAccept(ev, -1, "", out _).Should().BeFalse();
	}

	[Fact]
	public void TryAccept_RejectsWhenIncrementalNotTrue()
	{
		var ev = new AsrServerEvent
		{
			Type = "final",
			Text = "بِسْمِ",
			Reason = "word_stable",
			Incremental = false,
			UtteranceComplete = false,
			WordIndex = 0,
			StableText = "بِسْمِ"
		};

		LockedSpokenWordAdapter.TryAccept(ev, -1, "", out _).Should().BeFalse();
	}

	[Fact]
	public void TryAccept_AcceptsWhenIncrementalMissing()
	{
		var ev = new AsrServerEvent
		{
			Type = "final",
			Text = "بِسْمِ",
			Reason = "word_stable",
			Incremental = null,
			UtteranceComplete = false,
			WordIndex = 0,
			StableText = "بِسْمِ"
		};

		var ok = LockedSpokenWordAdapter.TryAccept(ev, -1, "", out var spoken);

		ok.Should().BeTrue();
		spoken!.Words.Should().Equal("بِسْمِ");
		ev.IsWordFinal.Should().BeTrue();
	}

	[Fact]
	public void TryAccept_RejectsWhenIncrementalFalse_ReportsReason()
	{
		var ev = new AsrServerEvent
		{
			Type = "final",
			Text = "بِسْمِ",
			Reason = "word_stable",
			Incremental = false,
			UtteranceComplete = false,
			WordIndex = 0,
			StableText = "بِسْمِ"
		};

		LockedSpokenWordAdapter.TryAccept(ev, -1, "", out _, out var reject)
			.Should().BeFalse();
		reject.Should().Be("incremental_false");
		ev.IsWordFinal.Should().BeFalse();
	}

	[Fact]
	public void TryAcceptLockedGrowth_TibaqaStableCatchUp()
	{
		var ok = LockedSpokenWordAdapter.TryAcceptLockedGrowth(
			"سبع سموات طباقا",
			lastAcceptedWordIndex: 1,
			previousLockedLine: "سبع سموات",
			out var spoken);

		ok.Should().BeTrue();
		spoken!.Words.Should().Equal("طباقا");
		spoken.StableText.Should().Be("سبع سموات طباقا");
		spoken.FromPhraseChunk.Should().BeTrue();
	}

	[Fact]
	public void TryAcceptLockedGrowth_RejectsNoGrowth()
	{
		LockedSpokenWordAdapter.TryAcceptLockedGrowth(
				"سبع سموات",
				lastAcceptedWordIndex: 1,
				previousLockedLine: "سبع سموات",
				out _)
			.Should().BeFalse();
	}

	[Fact]
	public void TryAccept_RejectsMissingStableText_WhenCannotSynthesize()
	{
		var ev = new AsrServerEvent
		{
			Type = "final",
			Text = "",
			Reason = "word_stable",
			Incremental = true,
			UtteranceComplete = false,
			WordIndex = 2,
			StableText = null
		};

		LockedSpokenWordAdapter.TryAccept(ev, 1, "بِسْمِ", out _).Should().BeFalse();
	}

	[Fact]
	public void TryAcceptTail_CatchUpFromStableText()
	{
		var ev = new AsrServerEvent
		{
			Type = "final",
			Text = "بِسْمِ اللَّهِ الرَّحْمَٰنِ",
			Reason = "manual_stop",
			Incremental = false,
			UtteranceComplete = true,
			StableText = "بِسْمِ اللَّهِ الرَّحْمَٰنِ"
		};

		var ok = LockedSpokenWordAdapter.TryAcceptTail(ev, 0, "بِسْمِ", out var spoken);

		ok.Should().BeTrue();
		spoken!.Words.Should().Equal("اللَّهِ", "الرَّحْمَٰنِ");
	}

	private static AsrServerEvent WordStable(string text, int index, string stable, bool chunk = false) =>
		new()
		{
			Type = "final",
			Text = text,
			Reason = "word_stable",
			Incremental = true,
			UtteranceComplete = false,
			WordIndex = index,
			StableText = stable,
			Chunk = chunk
		};
}
