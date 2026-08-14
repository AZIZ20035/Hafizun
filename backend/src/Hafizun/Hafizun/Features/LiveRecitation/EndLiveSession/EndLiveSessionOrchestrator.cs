using Hafizun.Common.Constants;
using Hafizun.Common.Models;
using Hafizun.Features.Common.WeeklyReflection;
using Hafizun.Features.PlanManagement.PlanReviewTask.Close.Create;
using MediatR;
using Microsoft.Extensions.Logging;

namespace Hafizun.Features.LiveRecitation.EndLiveSession
{
	public class EndLiveSessionOrchestrator
	{
		private readonly IMediator _mediator;
		private readonly ILogger<EndLiveSessionOrchestrator> _logger;

		public EndLiveSessionOrchestrator(
			IMediator mediator,
			ILogger<EndLiveSessionOrchestrator> logger)
		{
			_mediator = mediator;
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

			// Step 3: Use Common SessionReflection AI feature to generate detailed report feedback
			try
			{
				var reflectionCommand = new GenerateWeeklyReflectionCommand
				{
					Type = ReflectionType.Session,
					Accuracy = response.AccuracyPercentage,
					SessionsCount = 1,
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
