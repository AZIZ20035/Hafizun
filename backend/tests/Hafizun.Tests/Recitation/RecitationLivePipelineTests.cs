using System.Text.Json;
using FluentAssertions;
using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;
using Hafizun.Features.Recitation.Asr;
using Hafizun.Features.Recitation.Models;
using Hafizun.Features.Recitation.Services;

namespace Hafizun.Tests.Recitation;

/// <summary>
/// Phase 4 — live scoring path: adapter + OnLockedWord + session cursor, no partial.
/// Mirrors RecitationStreamingService.OnLockedWordAsync without SignalR/ASR sockets.
/// </summary>
public class RecitationLivePipelineTests
{
	private readonly WordComparisonEngine _engine = new();

	[Fact]
	public void PartialEvent_IsNeverAcceptedForScoring()
	{
		var ev = new AsrServerEvent
		{
			Type = "partial",
			Text = "تبارك",
			Reason = "word_stable",
			Incremental = true,
			StableText = "تبارك",
			WordIndex = 0
		};

		LockedSpokenWordAdapter.TryAccept(ev, -1, "", out _).Should().BeFalse();
		ev.IsWordFinal.Should().BeFalse();
	}

	[Fact]
	public void WordStable_CorrectLocks_PaintInOrder()
	{
		var session = NewSession("تبارك", "الذي", "بيده");

		ApplyWordStable(session, "تبارك", "تبارك");
		session.WordStatuses[0].Should().Be(WordStatus.Correct);
		session.Cursor.Should().Be(1);

		ApplyWordStable(session, "الذي", "تبارك الذي");
		session.WordStatuses[1].Should().Be(WordStatus.Correct);
		session.Cursor.Should().Be(2);
		session.LastPayload.Should().NotContain(e => e.WordIndex == 0);
	}

	[Fact]
	public void WordStable_SkipAWord_MissingThenLaterCorrect()
	{
		var session = NewSession("تبارك", "الذي", "بيده", "الملك");

		ApplyWordStable(session, "تبارك", "تبارك");
		ApplyWordStable(session, "بيده", "تبارك بيده");

		session.WordStatuses[1].Should().Be(WordStatus.Missing);
		session.WordStatuses[2].Should().Be(WordStatus.Correct);
		session.Cursor.Should().Be(3);
	}

	[Fact]
	public void WordStable_InsertParticle_Extra_CursorDoesNotSkipAhead()
	{
		var session = NewSession("تبارك", "الذي", "بيده");

		ApplyWordStable(session, "تبارك", "تبارك");
		var cursorAfterFirst = session.Cursor;

		ApplyWordStable(session, "في", "تبارك في");

		session.LastPayload.Should().Contain(e => e.Status == WordStatus.Extra && e.SpokenWord == "في");
		session.Cursor.Should().Be(cursorAfterFirst);
		session.WordStatuses[1].Should().Be(WordStatus.Hidden);

		ApplyWordStable(session, "الذي", "تبارك في الذي");
		session.WordStatuses[1].Should().Be(WordStatus.Correct);
		session.Cursor.Should().Be(2);
	}

	[Fact]
	public void ManualStop_ClearsLockedLine_NextTakeScoresFromCursor()
	{
		var session = NewSession("تبارك", "الذي", "بيده");

		ApplyWordStable(session, "تبارك", "تبارك");
		session.Cursor.Should().Be(1);

		// OnUtteranceComplete: caption buffers reset, mushaf cursor kept, socket stays open.
		session.LockedTranscript = string.Empty;
		session.TakeStartCursor = null;
		session.SpokenWordsEvaluatedInUtterance = 0;
		session.LastAsrWordIndexInUtterance = -1;

		ApplyWordStable(session, "الذي", "الذي");
		session.WordStatuses[1].Should().Be(WordStatus.Correct);
		session.Cursor.Should().Be(2);
	}

	[Fact]
	public void WordEvaluationResult_JsonShape_IsUnchanged()
	{
		var eval = new WordEvaluation
		{
			WordIndex = 3,
			ExpectedWord = "الملك",
			SpokenWord = "الملك",
			Status = WordStatus.Correct,
			Notes = [new EvaluationNote { Type = "Pronunciation", Message = "Minor form difference" }],
			Message = "Minor form difference",
			Sequence = 7
		};

		var json = JsonSerializer.Serialize(eval, new JsonSerializerOptions
		{
			PropertyNamingPolicy = JsonNamingPolicy.CamelCase
		});

		using var doc = JsonDocument.Parse(json);
		var root = doc.RootElement;
		root.GetProperty("wordIndex").GetInt32().Should().Be(3);
		root.GetProperty("expectedWord").GetString().Should().Be("الملك");
		root.GetProperty("spokenWord").GetString().Should().Be("الملك");
		root.GetProperty("status").GetInt32().Should().Be((int)WordStatus.Correct);
		root.GetProperty("notes").ValueKind.Should().Be(JsonValueKind.Array);
		root.GetProperty("message").GetString().Should().NotBeNullOrWhiteSpace();
		root.GetProperty("sequence").GetInt32().Should().Be(7);
	}

	[Fact]
	public void LaterTake_GapRepair_DoesNotRecolorPrefix()
	{
		var prefix = Enumerable.Range(0, 60).Select(i => $"ق{i:0000}ق{i:0000}");
		var session = NewSession(prefix.Concat(["هل", "ترى", "من", "فطور", "ثم"]).ToArray());
		foreach (var word in session.ExpectedWords)
			word.AyahNumber = word.GlobalIndex < 60 ? 1 : 2;

		for (var i = 0; i < 60; i++)
		{
			session.WordStatuses[i] = WordStatus.Correct;
			session.SpokenWords[i] = session.ExpectedWords[i].Text;
		}

		session.Cursor = 60;
		session.LockedTranscript = string.Empty;
		session.TakeStartCursor = null;
		session.LastAsrWordIndexInUtterance = -1;

		ApplyWordStable(session, "فطور", "هل ترى فطور");
		session.TakeStartCursor.Should().Be(60);
		session.WordStatuses[62].Should().Be(WordStatus.Missing);
		session.WordStatuses[63].Should().Be(WordStatus.Correct);
		session.Cursor.Should().Be(64);

		ApplyWordStable(session, "من", "هل ترى من فطور");
		session.WordStatuses[62].Should().Be(WordStatus.Correct);
		session.LastPayload.Should().NotContain(e => e.WordIndex < 60);
		session.LastPayload.Should().NotContain(e => e.WordIndex == 61);
		session.WordStatuses[1].Should().Be(WordStatus.Correct);
	}

	[Fact]
	public void FullSession_AlFatiha_CorrectSkipInsertStopGapRepair()
	{
		var session = NewAyahSession(
			(1, "بِسْمِ"), (1, "ٱللَّهِ"), (1, "ٱلرَّحْمَٰنِ"), (1, "ٱلرَّحِيمِ"),
			(2, "ٱلْحَمْدُ"), (2, "لِلَّهِ"), (2, "رَبِّ"), (2, "ٱلْعَٰلَمِينَ"),
			(3, "ٱلرَّحْمَٰنِ"), (3, "ٱلرَّحِيمِ"),
			(4, "مَٰلِكِ"), (4, "يَوْمِ"), (4, "ٱلدِّينِ"),
			(5, "إِيَّاكَ"), (5, "نَعْبُدُ"), (5, "وَإِيَّاكَ"), (5, "نَسْتَعِينُ"));

		var line = new List<string>();
		void LockNext(string asr)
		{
			line.Add(asr);
			ApplyWordStable(session, asr, string.Join(" ", line));
		}

		void StopTake()
		{
			session.LockedTranscript = string.Empty;
			session.TakeStartCursor = null;
			session.SpokenWordsEvaluatedInUtterance = 0;
			session.LastAsrWordIndexInUtterance = -1;
			line.Clear();
		}

		LockNext("بسم");
		LockNext("الله");
		LockNext("الرحمن");
		LockNext("الرحيم");
		session.WordStatuses[0].Should().Be(WordStatus.Correct);
		session.WordStatuses[1].Should().Be(WordStatus.Correct);
		session.WordStatuses[2].Should().Be(WordStatus.Correct);
		session.WordStatuses[3].Should().Be(WordStatus.Correct);
		session.WordStatuses[8].Should().Be(WordStatus.Hidden);
		session.Cursor.Should().Be(4);

		LockNext("الحمد");
		LockNext("لله");
		LockNext("العالمين");
		session.WordStatuses[6].Should().Be(WordStatus.Missing);
		session.WordStatuses[7].Should().Be(WordStatus.Correct);
		session.Cursor.Should().Be(8);

		LockNext("الرحمن");
		LockNext("الرحيم");
		session.WordStatuses[8].Should().Be(WordStatus.Correct);
		session.WordStatuses[9].Should().Be(WordStatus.Correct);

		LockNext("مالك");
		var afterMalik = session.Cursor;
		LockNext("في");
		session.LastPayload.Should().Contain(e => e.Status == WordStatus.Extra && e.SpokenWord == "في");
		session.Cursor.Should().Be(afterMalik);
		session.WordStatuses[11].Should().Be(WordStatus.Hidden);

		LockNext("يوم");
		LockNext("الدين");
		session.WordStatuses[11].Should().Be(WordStatus.Correct);
		session.WordStatuses[12].Should().Be(WordStatus.Correct);
		session.Cursor.Should().Be(13);

		StopTake();
		session.Cursor.Should().Be(13);

		LockNext("اياك");
		session.TakeStartCursor.Should().Be(13);
		session.WordStatuses[13].Should().Be(WordStatus.Correct);

		LockNext("نستعين");
		session.WordStatuses[14].Should().Be(WordStatus.Missing);
		session.WordStatuses[15].Should().Be(WordStatus.Missing);
		session.WordStatuses[16].Should().Be(WordStatus.Correct);

		ApplyWordStable(session, "نعبد", "اياك نعبد واياك نستعين");
		session.WordStatuses[14].Should().Be(WordStatus.Correct);
		session.WordStatuses[15].Should().Be(WordStatus.Correct);
		session.LastPayload.Should().NotContain(e => e.WordIndex < 13);
		session.WordStatuses[0].Should().Be(WordStatus.Correct);
		session.WordStatuses[6].Should().Be(WordStatus.Missing);
		session.Cursor.Should().Be(17);
	}

	private static LiveSession NewAyahSession(params (int Ayah, string Text)[] words)
	{
		var expected = words
			.Select((w, i) => new SessionWord
			{
				GlobalIndex = i,
				SurahNumber = 1,
				AyahNumber = w.Ayah,
				WordNumber = i + 1,
				Text = w.Text,
				ImlaeiText = w.Text,
				NormalizedText = ArabicNormalizer.Normalize(w.Text)
			})
			.ToList();

		var statuses = expected.ToDictionary(w => w.GlobalIndex, _ => WordStatus.Hidden);
		return new LiveSession
		{
			ExpectedWords = expected,
			WordStatuses = statuses
		};
	}

	private static LiveSession NewSession(params string[] words)
	{
		var expected = words
			.Select((text, i) => new SessionWord
			{
				GlobalIndex = i,
				SurahNumber = 67,
				AyahNumber = 1,
				WordNumber = i + 1,
				Text = text,
				ImlaeiText = text,
				NormalizedText = ArabicNormalizer.Normalize(text)
			})
			.ToList();

		var statuses = expected.ToDictionary(w => w.GlobalIndex, _ => WordStatus.Hidden);
		return new LiveSession
		{
			ExpectedWords = expected,
			WordStatuses = statuses
		};
	}

	private void ApplyWordStable(LiveSession session, string text, string stable)
	{
		var ev = new AsrServerEvent
		{
			Type = "final",
			Text = text,
			Reason = "word_stable",
			Incremental = true,
			UtteranceComplete = false,
			WordIndex = LockedSpokenWordAdapter.CountWords(stable) - 1,
			StableText = stable
		};

		ev.IsWordFinal.Should().BeTrue();
		LockedSpokenWordAdapter.TryAccept(
				ev,
				session.LastAsrWordIndexInUtterance,
				session.LockedTranscript,
				out var spoken,
				out var reject)
			.Should().BeTrue(reject ?? "accept");

		session.LastAsrWordIndexInUtterance = Math.Max(
			session.LastAsrWordIndexInUtterance,
			spoken!.WordIndex);

		var previous = session.LockedTranscript;
		if (string.IsNullOrWhiteSpace(previous))
			session.TakeStartCursor = session.Cursor;

		session.LockedTranscript = spoken.StableText;

		var result = _engine.OnLockedWord(
			session.ExpectedWords,
			session.Cursor,
			spoken,
			session.WordStatuses,
			previous,
			session.TakeStartCursor);

		var seq = session.EvaluationSequence;
		foreach (var evaluation in result.Evaluations)
		{
			evaluation.Sequence = ++seq;
			if (evaluation.Status == WordStatus.Extra)
				continue;
			session.WordStatuses[evaluation.WordIndex] = evaluation.Status;
			session.SpokenWords[evaluation.WordIndex] = evaluation.SpokenWord;
		}

		session.EvaluationSequence = seq;
		session.Cursor = result.NewCursor;
		session.LastPayload = result.Evaluations;
	}

	private sealed class LiveSession
	{
		public List<SessionWord> ExpectedWords { get; init; } = [];
		public Dictionary<int, WordStatus> WordStatuses { get; init; } = [];
		public Dictionary<int, string> SpokenWords { get; } = [];
		public int Cursor { get; set; }
		public int? TakeStartCursor { get; set; }
		public string LockedTranscript { get; set; } = string.Empty;
		public int LastAsrWordIndexInUtterance { get; set; } = -1;
		public int SpokenWordsEvaluatedInUtterance { get; set; }
		public int EvaluationSequence { get; set; }
		public List<WordEvaluation> LastPayload { get; set; } = [];
	}
}
