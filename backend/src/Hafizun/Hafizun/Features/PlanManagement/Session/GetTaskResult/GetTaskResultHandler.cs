using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Hafizun.Domain.Enums;
using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;

namespace Hafizun.Features.PlanManagement.Session.GetTaskResult
{
	public class GetTaskResultHandler : IRequestHandler<GetTaskResultQuery, RequestResult<GetTaskResultResponse>>
	{
		private readonly AppDbContext _appContext;
		private readonly QuranDbContext _quranContext;

		public GetTaskResultHandler(AppDbContext appContext, QuranDbContext quranContext)
		{
			_appContext = appContext;
			_quranContext = quranContext;
		}

		public async Task<RequestResult<GetTaskResultResponse>> Handle(
			GetTaskResultQuery request,
			CancellationToken cancellationToken)
		{
			if (string.IsNullOrWhiteSpace(request.UserId))
			{
				return RequestResult<GetTaskResultResponse>.Failure(
					default!,
					"المستخدم غير مسجل الدخول.",
					ErrorCode.Unauthorized);
			}

			// ── 1. Identify and verify task ──
			bool isMemorization = false;
			Guid planId = Guid.Empty;
			string planTitle = string.Empty;
			string resolvedTaskType = string.Empty;
			List<int> pages = new();
			PlanItemStatus taskStatus = PlanItemStatus.Available;
			DateTime? taskCompletedAt = null;

			var taskTypeNormalized = request.TaskType?.Trim().ToLowerInvariant();

			if (taskTypeNormalized is "newmemorization" or "memorization")
			{
				var memSession = await _appContext.PlanMemorizationSessions
					.AsNoTracking()
					.Include(s => s.Plan)
					.FirstOrDefaultAsync(
						s => s.Id == request.TaskId && !s.IsDeleted && s.Plan.UserId == request.UserId,
						cancellationToken);

				if (memSession is null)
				{
					return RequestResult<GetTaskResultResponse>.Failure(
						default!,
						"جلسة الحفظ غير موجودة أو لا تنتمي للمستخدم الحالي.",
						ErrorCode.NotFound);
				}

				isMemorization = true;
				resolvedTaskType = "NewMemorization";
				planId = memSession.PlanId;
				planTitle = memSession.Plan.PlanName;
				pages = memSession.Pages ?? new List<int>();
				taskStatus = memSession.Status;
				taskCompletedAt = memSession.CompletedAt;
			}
			else if (taskTypeNormalized is "nearreview" or "farreview" or "review" or "reviewtask")
			{
				var reviewTask = await _appContext.PlanReviewTasks
					.AsNoTracking()
					.Include(t => t.Plan)
					.FirstOrDefaultAsync(
						t => t.Id == request.TaskId && !t.IsDeleted && t.Plan.UserId == request.UserId,
						cancellationToken);

				if (reviewTask is null)
				{
					return RequestResult<GetTaskResultResponse>.Failure(
						default!,
						"مهمة المراجعة غير موجودة أو لا تنتمي للمستخدم الحالي.",
						ErrorCode.NotFound);
				}

				isMemorization = false;
				resolvedTaskType = reviewTask.ReviewType.ToString();
				planId = reviewTask.PlanId;
				planTitle = reviewTask.Plan.PlanName;
				pages = reviewTask.Pages ?? new List<int>();
				taskStatus = reviewTask.Status;
				taskCompletedAt = reviewTask.CompletedAt;
			}
			else
			{
				// Auto-detect by checking PlanMemorizationSessions first, then PlanReviewTasks
				var memSession = await _appContext.PlanMemorizationSessions
					.AsNoTracking()
					.Include(s => s.Plan)
					.FirstOrDefaultAsync(
						s => s.Id == request.TaskId && !s.IsDeleted && s.Plan.UserId == request.UserId,
						cancellationToken);

				if (memSession is not null)
				{
					isMemorization = true;
					resolvedTaskType = "NewMemorization";
					planId = memSession.PlanId;
					planTitle = memSession.Plan.PlanName;
					pages = memSession.Pages ?? new List<int>();
					taskStatus = memSession.Status;
					taskCompletedAt = memSession.CompletedAt;
				}
				else
				{
					var reviewTask = await _appContext.PlanReviewTasks
						.AsNoTracking()
						.Include(t => t.Plan)
						.FirstOrDefaultAsync(
							t => t.Id == request.TaskId && !t.IsDeleted && t.Plan.UserId == request.UserId,
							cancellationToken);

					if (reviewTask is not null)
					{
						isMemorization = false;
						resolvedTaskType = reviewTask.ReviewType.ToString();
						planId = reviewTask.PlanId;
						planTitle = reviewTask.Plan.PlanName;
						pages = reviewTask.Pages ?? new List<int>();
						taskStatus = reviewTask.Status;
						taskCompletedAt = reviewTask.CompletedAt;
					}
					else
					{
						return RequestResult<GetTaskResultResponse>.Failure(
							default!,
							"المهمة غير موجودة أو لا تنتمي للمستخدم الحالي.",
							ErrorCode.NotFound);
					}
				}
			}

			// ── 2. Fetch Plan Reflection Reports ──
			var reports = await _appContext.Reports
				.AsNoTracking()
				.Where(r => r.PlanId == planId && !(r is GeneralReport))
				.OrderByDescending(r => r.CreatedAt)
				.Take(5)
				.Select(r => new TaskReportDto
				{
					Id = r.Id,
					PlanId = r.PlanId,
					RecitationResultId = r.RecitationResultId,
					Summary = r.Summary,
					BestPracticeTimeRecommendation = r.BestPracticeTimeRecommendation,
					FocusAreas = r.FocusAreas,
					NextSessionAdvice = r.NextSessionAdvice,
					CreatedAt = r.CreatedAt
				})
				.ToListAsync(cancellationToken);

			// ── 3. Fetch Recitation Results & Word Results for this Task ──
			var recitationResultsQuery = _appContext.RecitationResults
				.AsNoTracking()
				.Include(r => r.WordResults)
				.Include(r => r.Report)
				.Where(r => r.UserId == request.UserId);

			if (isMemorization)
			{
				recitationResultsQuery = recitationResultsQuery.Where(r => r.PlanMemorizationSessionId == request.TaskId);
			}
			else
			{
				recitationResultsQuery = recitationResultsQuery.Where(r => r.PlanReviewTaskId == request.TaskId);
			}

			var recitationResults = await recitationResultsQuery
				.OrderByDescending(r => r.CompletedAt)
				.ToListAsync(cancellationToken);

			TaskRecitationResultDto? latestResultDto = null;
			var wordResultsDto = new List<TaskWordResultDto>();
			var allAttemptsDto = new List<TaskRecitationResultDto>();

			if (recitationResults.Count > 0)
			{
				foreach (var r in recitationResults)
				{
					var matchedReportDto = r.Report != null
						? new TaskReportDto
						{
							Id = r.Report.Id,
							PlanId = r.Report.PlanId,
							RecitationResultId = r.Report.RecitationResultId,
							Summary = r.Report.Summary,
							BestPracticeTimeRecommendation = r.Report.BestPracticeTimeRecommendation,
							FocusAreas = r.Report.FocusAreas,
							NextSessionAdvice = r.Report.NextSessionAdvice,
							CreatedAt = r.Report.CreatedAt
						}
						: reports.FirstOrDefault(rep => rep.RecitationResultId == r.Id || rep.Id == r.ReportId);

					allAttemptsDto.Add(new TaskRecitationResultDto
					{
						Id = r.Id,
						ReportId = r.ReportId ?? matchedReportDto?.Id,
						AccuracyPercentage = r.AccuracyPercentage,
						TotalWords = r.TotalWords,
						CorrectWords = r.CorrectWords,
						MistakeCount = r.MistakeCount,
						DurationTicks = r.DurationTicks,
						DurationSeconds = Math.Round(r.DurationTicks / 10_000_000.0, 1),
						StartedAt = r.StartedAt,
						CompletedAt = r.CompletedAt,
						Report = matchedReportDto
					});
				}

				var latestResult = recitationResults[0];
				latestResultDto = allAttemptsDto[0];

				if (latestResult.WordResults is { Count: > 0 })
				{
					var surahNumbers = latestResult.WordResults
						.Select(w => w.SurahNumber)
						.Distinct()
						.ToList();

					var surahMap = await _quranContext.Surahs
						.AsNoTracking()
						.Where(s => surahNumbers.Contains(s.Id))
						.ToDictionaryAsync(
							s => s.Id,
							s => !string.IsNullOrWhiteSpace(s.NameArabic) ? s.NameArabic : s.Name,
							cancellationToken);

					wordResultsDto = latestResult.WordResults
						.OrderBy(w => w.PageNumber)
						.ThenBy(w => w.SurahNumber)
						.ThenBy(w => w.AyahNumber)
						.ThenBy(w => w.WordNumber)
						.Select(w => new TaskWordResultDto
						{
							Id = w.Id,
							GlobalIndex = w.GlobalIndex,
							PageNumber = w.PageNumber,
							SurahNumber = w.SurahNumber,
							SurahName = surahMap.TryGetValue(w.SurahNumber, out var sName) ? sName : $"سورة {w.SurahNumber}",
							AyahNumber = w.AyahNumber,
							WordNumber = w.WordNumber,
							ExpectedWord = w.ExpectedWord,
							SpokenWord = string.IsNullOrEmpty(w.SpokenWord) ? null : w.SpokenWord,
							Status = w.Status,
							Reason = w.Status switch
							{
								WordStatus.Wrong => "خطأ في النطق",
								WordStatus.Missing => "كلمة محذوفة لم تُقرأ",
								WordStatus.Extra => "زيادة في التلاوة",
								WordStatus.Correct => "صحيح",
								_ => "تنبيه خطأ"
							}
						})
						.ToList();
				}
			}

			var response = new GetTaskResultResponse
			{
				TaskId = request.TaskId,
				TaskType = resolvedTaskType,
				PlanId = planId,
				PlanTitle = planTitle,
				Pages = pages,
				TaskStatus = taskStatus,
				TaskCompletedAt = taskCompletedAt,
				RecitationResult = latestResultDto,
				WordResults = wordResultsDto,
				Reports = reports,
				AllAttempts = allAttemptsDto
			};

			return RequestResult<GetTaskResultResponse>.Success(response, "تم جلب نتيجة وتفاصيل المهمة بنجاح.");
		}
	}
}
