namespace Hafizun.Features.LiveRecitation.EndLiveSession
{
	public class EndLiveSessionResponse
	{
		public double AccuracyPercentage { get; set; }
		public int TotalWords { get; set; }
		public int CorrectWords { get; set; }
		public int MistakeCount { get; set; }
		public double DurationSeconds { get; set; }
	}
}
