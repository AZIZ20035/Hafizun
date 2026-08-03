using Hafizun.Features.FreeRecitation.Enums;

namespace Hafizun.Features.FreeRecitation.Models
{
	public sealed class WordEvaluation
	{
		public int WordIndex { get; set; }
		public string ExpectedWord { get; set; } = string.Empty;
		public string SpokenWord { get; set; } = string.Empty;
		public WordStatus Status { get; set; }
		public List<EvaluationNote> Notes { get; set; } = [];

		/// <summary>Short UI message for the frontend (status + primary note).</summary>
		public string Message { get; set; } = string.Empty;

		/// <summary>Monotonic session sequence for real-time paint order.</summary>
		public int Sequence { get; set; }
	}
}
