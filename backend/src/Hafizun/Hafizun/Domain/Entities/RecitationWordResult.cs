using Hafizun.Features.FreeRecitation.Enums;

namespace Hafizun.Domain.Entities
{
	/// <summary>
	/// Per-word evaluation snapshot persisted after a live recitation session.
	/// </summary>
	public class RecitationWordResult
	{
		public Guid Id { get; set; }
		public Guid RecitationResultId { get; set; }

		public int GlobalIndex { get; set; }
		public int PageNumber { get; set; }
		public int SurahNumber { get; set; }
		public int AyahNumber { get; set; }
		public int WordNumber { get; set; }

		public string ExpectedWord { get; set; } = string.Empty;
		public string SpokenWord { get; set; } = string.Empty;
		public WordStatus Status { get; set; }

		// Navigation
		public RecitationResult RecitationResult { get; set; } = null!;
	}
}
