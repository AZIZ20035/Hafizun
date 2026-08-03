using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;

namespace Hafizun.Features.Recitation.Services
{
	/// <summary>Builds short FE-facing messages from status + notes.</summary>
	public static class WordEvaluationMessageFactory
	{
		public static string For(WordStatus status, IReadOnlyList<EvaluationNote> notes)
		{
			if (notes is { Count: > 0 } && !string.IsNullOrWhiteSpace(notes[0].Message))
			{
				// Prefer the first note when it is more specific than the status label.
				if (status is WordStatus.Correct or WordStatus.Wrong or WordStatus.Missing or WordStatus.Extra)
					return notes[0].Message!;
			}

			return status switch
			{
				WordStatus.Correct => "Correct",
				WordStatus.Wrong => "Different word.",
				WordStatus.Missing => "Skipped or missed word.",
				WordStatus.Extra => "Extra word beyond expected text.",
				WordStatus.Hidden => "Hidden",
				_ => status.ToString()
			};
		}

		public static void ApplyMessages(IEnumerable<WordEvaluation> evaluations)
		{
			foreach (var evaluation in evaluations)
				evaluation.Message = For(evaluation.Status, evaluation.Notes);
		}
	}
}
