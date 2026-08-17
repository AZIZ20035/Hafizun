using Hafizun.Domain.Enums;
using Hafizun.Features.FreeRecitation.Enums;
using System;
using System.Collections.Generic;

namespace Hafizun.Features.PlanManagement.Session.GetTaskResult
{
	public class GetTaskResultResponse
	{
		public Guid TaskId { get; set; }
		public string TaskType { get; set; } = string.Empty;
		public Guid PlanId { get; set; }
		public string PlanTitle { get; set; } = string.Empty;
		public List<int> Pages { get; set; } = new();
		public PlanItemStatus TaskStatus { get; set; }
		public DateTime? TaskCompletedAt { get; set; }

		public TaskRecitationResultDto? RecitationResult { get; set; }
		public List<TaskWordResultDto> WordResults { get; set; } = new();
		public List<TaskReportDto> Reports { get; set; } = new();
		public TaskReportDto? LatestReport => Reports.Count > 0 ? Reports[0] : null;
		public List<TaskRecitationResultDto> AllAttempts { get; set; } = new();
	}

	public class TaskRecitationResultDto
	{
		public Guid Id { get; set; }
		public Guid? ReportId { get; set; }
		public double AccuracyPercentage { get; set; }
		public int TotalWords { get; set; }
		public int CorrectWords { get; set; }
		public int MistakeCount { get; set; }
		public long DurationTicks { get; set; }
		public double DurationSeconds { get; set; }
		public DateTime StartedAt { get; set; }
		public DateTime CompletedAt { get; set; }
		public TaskReportDto? Report { get; set; }
	}

	public class TaskWordResultDto
	{
		public Guid Id { get; set; }
		public int GlobalIndex { get; set; }
		public int PageNumber { get; set; }
		public int SurahNumber { get; set; }
		public string SurahName { get; set; } = string.Empty;
		public int AyahNumber { get; set; }
		public int WordNumber { get; set; }
		public string ExpectedWord { get; set; } = string.Empty;
		public string? SpokenWord { get; set; }
		public WordStatus Status { get; set; }
		public string Reason { get; set; } = string.Empty;
	}

	public class TaskReportDto
	{
		public Guid Id { get; set; }
		public Guid PlanId { get; set; }
		public Guid? RecitationResultId { get; set; }
		public string Summary { get; set; } = string.Empty;
		public string? BestPracticeTimeRecommendation { get; set; }
		public string? FocusAreas { get; set; }
		public string? NextSessionAdvice { get; set; }
		public DateTime CreatedAt { get; set; }
	}
}
