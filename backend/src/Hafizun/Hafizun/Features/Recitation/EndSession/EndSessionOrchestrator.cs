using Hafizun.Common.Models;
using Hafizun.Features.Common.WeeklyReflection;
using MediatR;
using Microsoft.Extensions.Logging;

namespace Hafizun.Features.Recitation.EndSession
{
	public class EndSessionOrchestrator
	{
		private readonly IMediator _mediator;
		private readonly ILogger<EndSessionOrchestrator> _logger;

		public EndSessionOrchestrator(
			IMediator mediator,
			ILogger<EndSessionOrchestrator> logger)
		{
			_mediator = mediator;
			_logger = logger;
		}

		public async Task<RequestResult<EndSessionResponse>> OrchestrateAsync(
			EndSessionCommand command,
			CancellationToken cancellationToken = default)
		{
			// Step 1: Execute Tarteel session end logic via Handler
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
				return RequestResult<EndSessionResponse>.Success(response, sessionResult.message);
			}

			// Step 2: Use Common SessionReflection AI feature to generate detailed report feedback
			try
			{
				var reflectionCommand = new GenerateWeeklyReflectionCommand
				{
					Type = ReflectionType.Tarteel,
					Accuracy = response.AccuracyPercentage,
					SessionsCount = 1,
					StartAyah = response.StartAyah,
					EndAyah = response.EndAyah,
					LastReadAyah = response.LastReadAyah,
					LastReadSurahName = response.LastReadSurahName ?? response.SurahName,
					TargetRanges = string.IsNullOrEmpty(response.SurahName) ? [] : [
						new SessionSurahTarget
						{
							SurahNumber = response.SurahId,
							SurahName = response.SurahName,
							StartAyah = response.StartAyah,
							EndAyah = response.EndAyah
						}
					],
					SessionSurahs = string.IsNullOrEmpty(response.SurahName) ? new List<string>() : new List<string> { response.SurahName },
					UserMistakes = response.WordsNeedingAttention.Select(w => new UserMistakeEntry
					{
						SurahName = response.SurahName,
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
				_logger.LogWarning(ex, "Failed to orchestrate AI reflection report for Tarteel session; using default session comments.");
			}

			return RequestResult<EndSessionResponse>.Success(response, sessionResult.message);
		}
	}
}
