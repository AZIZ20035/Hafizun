using FluentAssertions;
using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;
using Hafizun.Features.Recitation.Services;

namespace Hafizun.Tests.Recitation;

public class WordEvaluationMessageFactoryTests
{
	[Theory]
	[InlineData(WordStatus.Correct, "Correct")]
	[InlineData(WordStatus.Wrong, "Different word.")]
	[InlineData(WordStatus.Missing, "Skipped or missed word.")]
	[InlineData(WordStatus.Extra, "Extra word beyond expected text.")]
	public void For_StatusWithoutNotes_UsesDefaultLabel(WordStatus status, string expected)
	{
		WordEvaluationMessageFactory.For(status, []).Should().Be(expected);
	}

	[Fact]
	public void For_PrefersFirstNoteMessage()
	{
		var notes = new List<EvaluationNote>
		{
			new() { Type = EvaluationNoteType.Tashkeel, Message = "Different harakah" }
		};

		WordEvaluationMessageFactory.For(WordStatus.Correct, notes)
			.Should().Be("Different harakah");
	}

	[Fact]
	public void ApplyMessages_SetsMessageOnEachEvaluation()
	{
		var evals = new List<WordEvaluation>
		{
			new() { WordIndex = 0, Status = WordStatus.Wrong, Notes = [] },
			new()
			{
				WordIndex = 1,
				Status = WordStatus.Correct,
				Notes = [new EvaluationNote { Type = EvaluationNoteType.Pronunciation, Message = "Minor form difference" }]
			}
		};

		WordEvaluationMessageFactory.ApplyMessages(evals);

		evals[0].Message.Should().Be("Different word.");
		evals[1].Message.Should().Be("Minor form difference");
	}
}
