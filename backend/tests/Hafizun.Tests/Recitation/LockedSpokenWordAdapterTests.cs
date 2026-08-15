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
	public void TryAccept_RejectsDuplicateOrStaleWordIndex()
	{
		var ev = WordStable("اللَّهِ", 1, "بِسْمِ اللَّهِ");

		LockedSpokenWordAdapter.TryAccept(ev, lastAcceptedWordIndex: 1, previousLockedLine: "بِسْمِ اللَّهِ", out _)
			.Should().BeFalse();
		LockedSpokenWordAdapter.TryAccept(ev, lastAcceptedWordIndex: 2, previousLockedLine: "بِسْمِ اللَّهِ الرَّحْمَٰنِ", out _)
			.Should().BeFalse();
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
	public void TryAccept_RejectsInconsistentWordCount()
	{
		// word_index=2 but stable_text only has 1 word
		var ev = WordStable("الرَّحْمَٰنِ", 2, "بِسْمِ");

		LockedSpokenWordAdapter.TryAccept(ev, 1, "بِسْمِ", out _).Should().BeFalse();
	}

	[Fact]
	public void TryAccept_MultiWordText_TakesFirstToken()
	{
		var ev = WordStable("اللَّهِ الرَّحْمَٰنِ", 1, "بِسْمِ اللَّهِ الرَّحْمَٰنِ");

		var ok = LockedSpokenWordAdapter.TryAccept(ev, 0, "بِسْمِ", out var spoken);

		ok.Should().BeTrue();
		spoken!.Words.Should().HaveCount(1);
		spoken.Words[0].Should().Be("اللَّهِ");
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
	public void TryAccept_RejectsMissingStableText_WhenCannotSynthesize()
	{
		var ev = new AsrServerEvent
		{
			Type = "final",
			Text = "الرَّحْمَٰنِ",
			Reason = "word_stable",
			Incremental = true,
			UtteranceComplete = false,
			WordIndex = 2,
			StableText = null
		};

		// previous has 1 word but idx=2 — cannot synthesize safely
		LockedSpokenWordAdapter.TryAccept(ev, 1, "بِسْمِ", out _).Should().BeFalse();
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
