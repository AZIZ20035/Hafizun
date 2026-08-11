namespace Hafizun.Features.LiveRecitation.StartLiveSession
{
	public class StartLiveSessionResponse
	{
		public string SessionId { get; set; } = string.Empty;
		public DateTime StartedAt { get; set; }

		/// <summary>
		/// Exact surah/ayah ranges loaded for this session, ordered by surah number.
		/// The frontend MUST load the same ranges to keep wordIndex aligned with backend ExpectedWords.
		/// </summary>
		public List<LiveSessionSurahRange> SurahRanges { get; set; } = new();

		/// <summary>
		/// All words loaded for this session. The frontend can use this directly to build the text
		/// instead of making subsequent calls to the ayahs endpoint.
		/// </summary>
		public List<Hafizun.Features.FreeRecitation.Models.SessionWord> Words { get; set; } = new();
	}

	public class LiveSessionSurahRange
	{
		public int SurahNumber { get; set; }
		public int StartAyah { get; set; }
		public int EndAyah { get; set; }
	}
}
