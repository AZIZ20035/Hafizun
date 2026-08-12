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
		/// Regular Imla'i Quran text from imlaei.db used for comparison engine.
		/// </summary>
		public string ImlaeiText { get; set; } = string.Empty;

		/// <summary>
		/// Precomputed letter form (dagger→alef) for fast compare / look-ahead.
		/// Filled at session start from ImlaeiText.
		/// </summary>
		public string NormalizedText { get; set; } = string.Empty;
	}
}
