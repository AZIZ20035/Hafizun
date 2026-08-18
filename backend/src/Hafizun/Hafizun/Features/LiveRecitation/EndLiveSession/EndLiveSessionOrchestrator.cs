using Hafizun.Common.Constants;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Hafizun.Features.Common.WeeklyReflection;
using Hafizun.Features.PlanManagement.PlanReviewTask.Close.Create;
using Hafizun.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Hafizun.Features.LiveRecitation.EndLiveSession
{
	public class EndLiveSessionOrchestrator
	{
		private readonly IMediator _mediator;
		private readonly AppDbContext _context;
		private readonly ILogger<EndLiveSessionOrchestrator> _logger;

		public EndLiveSessionOrchestrator(
			IMediator mediator,
			AppDbContext context,
			ILogger<EndLiveSessionOrchestrator> logger)
		{
			_mediator = mediator;
			_context = context;
			_logger = logger;
		}

		public async Task<RequestResult<EndLiveSessionResponse>> OrchestrateAsync(
			EndLiveSessionCommand command,
			CancellationToken cancellationToken = default)
		{
			// Step 1: Execute core live session end logic via Handler
			var sessionResult = await _mediator.Send(command, cancellationToken);
			if (!sessionResult.IsSuccess || sessionResult.Data is null || command.IsAborted)
			{
				return sessionResult;
			}

			var response = sessionResult.Data;

			

			// Handle 0 words recited case without calling AI service
			if (response.TotalWords == 0 || (response.CorrectWords == 0 && response.MistakeCount == 0))
			{
				response.AiCoachComments = new List<AiCoachCommentDto>
				{
					new AiCoachCommentDto
					{
						Id = "c1",
						Kind = "improvement",
						Title = "لم تُسجل تلاوة",
						Text = "لم يتم التقاط أي كلمات منطوقة خلال هذه الجلسة. يُرجى التحدث بوضوح بعد الضغط على الميكروفون."
					}
				};
				return RequestResult<EndLiveSessionResponse>.Success(response, sessionResult.message);
			}
      
      // Step 2: If this was a memorization session and user passed (Accuracy >= PassThreshold), trigger post-memorization review tasks creation
			if (response.IsMemorizationSession &&
			    response.AccuracyPercentage >= MemorizationSchedulingConstants.PassThreshold &&
			    response.PlanId.HasValue &&
			    response.Pages is { Count: > 0 })
			{
				try
				{
					var closeCommand = new CloseCommand
					{
						PlanId = response.PlanId.Value,
						ResolvedReviewPages = response.Pages
					};

					await _mediator.Send(closeCommand, cancellationToken);
				}
				catch (Exception ex)
				{
					_logger.LogError(ex, "Failed to create near review tasks via CloseCommand for plan {PlanId}", response.PlanId);
				}
			}

			int sessionsCount = 1;
			double previousAccuracy = 0;

			if (response.PlanId.HasValue)
			{
				try
				{
					var planResultsQuery = _context.RecitationResults
						.AsNoTracking()
						.Include(r => r.MemorizationSession)
						.Include(r => r.ReviewTask)
						.AsQueryable();

					if (response.IsMemorizationSession)
					{
						planResultsQuery = planResultsQuery.Where(r => r.MemorizationSession != null && r.MemorizationSession.PlanId == response.PlanId.Value);
					}
					else
					{
						planResultsQuery = planResultsQuery.Where(r => r.ReviewTask != null && r.ReviewTask.PlanId == response.PlanId.Value);
					}

					var planResults = await planResultsQuery
						.OrderByDescending(r => r.CompletedAt)
						.Select(r => r.AccuracyPercentage)
						.ToListAsync(cancellationToken);

					if (planResults.Count > 0)
					{
						sessionsCount = planResults.Count;
					}
					if (planResults.Count > 1)
					{
						previousAccuracy = planResults[1];
					}
				}
				catch (Exception exCount)
				{
					_logger.LogWarning(exCount, "Failed to retrieve past sessions count for plan {PlanId}", response.PlanId.Value);
				}
			}

      // Step 3: Use Common SessionReflection AI feature to generate detailed report feedback
			try
			{
				var reflectionCommand = new GenerateWeeklyReflectionCommand
				{
					Type = response.IsMemorizationSession ? ReflectionType.Session : ReflectionType.Revision,
					Accuracy = response.AccuracyPercentage,
					PreviousAccuracy = previousAccuracy,
					SessionsCount = sessionsCount,
					StartAyah = response.StartAyah,
					EndAyah = response.EndAyah,
					LastReadAyah = response.LastReadAyah,
					LastReadSurahName = response.LastReadSurahName,
					TargetRanges = response.SurahRanges.Select(r => new SessionSurahTarget
					{
						SurahNumber = r.SurahNumber,
						SurahName = r.SurahName,
						StartAyah = r.StartAyah,
						EndAyah = r.EndAyah
					}).ToList(),
					SessionSurahs = response.SurahRanges.Select(r => r.SurahName).Distinct().ToList(),
					UserMistakes = response.WordsNeedingAttention.Select(w => new UserMistakeEntry
					{
						SurahName = response.SurahRanges.FirstOrDefault(r => r.SurahNumber == w.SurahId)?.SurahName ?? $"سورة {w.SurahId}",
						AyahNumber = w.AyahNumber,
						Description = $"الكلمة المتوقعة '{w.ExpectedWord}'" +
						              (string.IsNullOrEmpty(w.SpokenWord) ? " (لم تُقرأ)" : $" - المنطوقة '{w.SpokenWord}'") +
						              $" ({w.Reason})"
					}).ToList()
				};

				var reflectionResult = await _mediator.Send(reflectionCommand, cancellationToken);
				if (reflectionResult.IsSuccess && reflectionResult.Data is not null)
				{
					var reflection = reflectionResult.Data;
					var aiComments = new List<AiCoachCommentDto>();

					if (!string.IsNullOrWhiteSpace(reflection.Summary))
					{
						aiComments.Add(new AiCoachCommentDto
						{
							Id = "c1",
							Kind = response.AccuracyPercentage >= 85 ? "praise" : "improvement",
							Title = "تقييم الجلسة والأداء",
							Text = reflection.Summary
						});
					}

					if (!string.IsNullOrWhiteSpace(reflection.FocusAreas))
					{
						aiComments.Add(new AiCoachCommentDto
						{
							Id = "c2",
							Kind = "improvement",
							Title = "مواضع تحتاج إلى تركيز",
							Text = reflection.FocusAreas
						});
					}

					if (!string.IsNullOrWhiteSpace(reflection.NextSessionAdvice))
					{
						aiComments.Add(new AiCoachCommentDto
						{
							Id = "c3",
							Kind = "rule",
							Title = "توصيات للجلسة القادمة",
							Text = reflection.NextSessionAdvice
						});
					}

					if (aiComments.Count > 0)
					{
						response.AiCoachComments = aiComments;
					}

					// Persist or Update AI reflection report in Report entity for live session plan
					try
					{
						if (response.PlanId.HasValue)
						{
							RecitationResult? currentRecResult = null;
							if (response.RecitationResultId.HasValue)
							{
								currentRecResult = await _context.RecitationResults
									.FirstOrDefaultAsync(r => r.Id == response.RecitationResultId.Value, cancellationToken);
							}

							Report? existingReport = null;

							if (currentRecResult != null)
							{
								if (currentRecResult.PlanMemorizationSessionId.HasValue)
								{
									var prevResultIds = await _context.RecitationResults
										.Where(r => r.PlanMemorizationSessionId == currentRecResult.PlanMemorizationSessionId && r.Id != currentRecResult.Id)
										.Select(r => r.Id)
										.ToListAsync(cancellationToken);

									if (prevResultIds.Count > 0)
									{
										existingReport = await _context.Reports
											.FirstOrDefaultAsync(r => r.RecitationResultId.HasValue && prevResultIds.Contains(r.RecitationResultId.Value), cancellationToken);
									}
								}
								else if (currentRecResult.PlanReviewTaskId.HasValue)
								{
									var prevResultIds = await _context.RecitationResults
										.Where(r => r.PlanReviewTaskId == currentRecResult.PlanReviewTaskId && r.Id != currentRecResult.Id)
										.Select(r => r.Id)
										.ToListAsync(cancellationToken);

									if (prevResultIds.Count > 0)
									{
										existingReport = await _context.Reports
											.FirstOrDefaultAsync(r => r.RecitationResultId.HasValue && prevResultIds.Contains(r.RecitationResultId.Value), cancellationToken);
									}
								}
							}

							if (existingReport != null)
							{
								// User re-recited: Update existing report with latest reflection
								existingReport.Summary = reflection.Summary ?? string.Empty;
								existingReport.BestPracticeTimeRecommendation = reflection.BestPracticeTimeRecommendation ?? string.Empty;
								existingReport.FocusAreas = reflection.FocusAreas ?? string.Empty;
								existingReport.NextSessionAdvice = reflection.NextSessionAdvice ?? string.Empty;
								existingReport.CreatedAt = DateTime.UtcNow;
								existingReport.RecitationResultId = response.RecitationResultId;

								if (currentRecResult != null)
								{
									currentRecResult.ReportId = existingReport.Id;
								}

								await _context.SaveChangesAsync(cancellationToken);
								response.ReportId = existingReport.Id;
								_logger.LogInformation("Updated existing Report {ReportId} for re-recited session.", existingReport.Id);
							}
							else
							{
								// First time: Save a new report
								var report = new Report
								{
									Id = Guid.NewGuid(),
									PlanId = response.PlanId.Value,
									RecitationResultId = response.RecitationResultId,
									Summary = reflection.Summary ?? string.Empty,
									BestPracticeTimeRecommendation = reflection.BestPracticeTimeRecommendation ?? string.Empty,
									FocusAreas = reflection.FocusAreas ?? string.Empty,
									NextSessionAdvice = reflection.NextSessionAdvice ?? string.Empty,
									CreatedAt = DateTime.UtcNow
								};

								_context.Reports.Add(report);

								if (currentRecResult != null)
								{
									currentRecResult.ReportId = report.Id;
								}

								await _context.SaveChangesAsync(cancellationToken);
								response.ReportId = report.Id;
								_logger.LogInformation("Saved new Report {ReportId} for first-time session recitation.", report.Id);
							}
						}
					}
					catch (Exception exReport)
					{
						_logger.LogWarning(exReport, "Failed to save or update AI reflection report in Report entity.");
					}
				}
			}
			catch (Exception ex)
			{
				_logger.LogWarning(ex, "Failed to orchestrate AI reflection report for live session; using default session comments.");
			}

			return RequestResult<EndLiveSessionResponse>.Success(response, sessionResult.message);
		}
	}
}
