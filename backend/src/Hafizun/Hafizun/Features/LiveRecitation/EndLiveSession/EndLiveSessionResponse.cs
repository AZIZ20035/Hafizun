namespace Hafizun.Features.LiveRecitation.EndLiveSession
{
	public class EndLiveSessionResponse
	{
		public string SessionId { get; set; } = string.Empty;
		public int SurahId { get; set; }
		public string SurahName { get; set; } = string.Empty;
		public int StartAyah { get; set; }
		public int EndAyah { get; set; }
		public int? LastReadAyah { get; set; }
		public string? LastReadSurahName { get; set; }
		public int? LastReadSurahId { get; set; }

		public bool IsMultiSurah { get; set; }
		public List<SurahRangeDto> SurahRanges { get; set; } = new();

		public double AccuracyPercentage { get; set; }
		public double DurationSeconds { get; set; }
		public int TotalWords { get; set; }
		public int CorrectWords { get; set; }
		public int MistakeCount { get; set; }

		public bool IsMemorizationSession { get; set; }
		public Guid? PlanId { get; set; }
		public Guid? RecitationResultId { get; set; }
		public Guid? ReportId { get; set; }
		public List<int> Pages { get; set; } = new();

		public List<AiCoachCommentDto> AiCoachComments { get; set; } = new();
		public List<WordAttentionItemDto> WordsNeedingAttention { get; set; } = new();
	}

	public class SurahRangeDto
	{
		public int SurahNumber { get; set; }
		public string SurahName { get; set; } = string.Empty;
		public int StartAyah { get; set; }
		public int EndAyah { get; set; }
	}

	public class AiCoachCommentDto
	{
		public string Id { get; set; } = string.Empty;
		public string Kind { get; set; } = "praise"; // "praise" | "improvement" | "rule"
		public string Title { get; set; } = string.Empty;
		public string Text { get; set; } = string.Empty;
	}

	public class WordAttentionItemDto
	{
		public int WordIndex { get; set; }
		public int PageNumber { get; set; }
		public int SurahId { get; set; }
		public int AyahNumber { get; set; }
		public string ExpectedWord { get; set; } = string.Empty;
		public string? SpokenWord { get; set; }
		public string Reason { get; set; } = string.Empty;
	}
}
