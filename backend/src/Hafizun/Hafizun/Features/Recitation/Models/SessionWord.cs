namespace Hafizun.Features.FreeRecitation.Models
{
	public sealed class SessionWord
	{
		public int GlobalIndex { get; set; }
		public int PageNumber { get; set; }
		public int SurahNumber { get; set; }
		public int AyahNumber { get; set; }
		public int WordNumber { get; set; }
		public string Text { get; set; } = string.Empty;

		/// <summary>
		/// Precomputed letter form (dagger→alef) for fast compare / look-ahead.
		/// Filled at session start.
		/// </summary>
		public string NormalizedText { get; set; } = string.Empty;
	}
}
