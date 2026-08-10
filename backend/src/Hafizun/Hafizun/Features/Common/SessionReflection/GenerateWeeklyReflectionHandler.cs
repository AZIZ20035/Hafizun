using System.Text.Json;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using MediatR;
using Microsoft.Extensions.Logging;

namespace Hafizun.Features.Common.WeeklyReflection
{
	public class GenerateWeeklyReflectionHandler
		: IRequestHandler<GenerateWeeklyReflectionCommand,
						  RequestResult<GenerateWeeklyReflectionResponse>>
	{
		private readonly IAiService _aiService;
		private readonly ILogger<GenerateWeeklyReflectionHandler> _logger;

		public GenerateWeeklyReflectionHandler(IAiService aiService,
			ILogger<GenerateWeeklyReflectionHandler> logger)
		{
			_aiService = aiService;
			_logger = logger;
		}

		public async Task<RequestResult<GenerateWeeklyReflectionResponse>> Handle(
			GenerateWeeklyReflectionCommand command,
			CancellationToken cancellationToken)
		{
			try
			{
				var (systemPrompt, userPrompt) = WeeklyReflectionPromptBuilder.Build(command);

				var aiResult = await _aiService.GenerateAsync(userPrompt, systemPrompt, maxTokens: 2000, cancellationToken: cancellationToken);

				if (string.IsNullOrWhiteSpace(aiResult))
				{
					_logger.LogWarning("AI service returned empty response for weekly reflection.");
					return RequestResult<GenerateWeeklyReflectionResponse>.Failure(null!, "لم يتم استلام رد من خدمة الذكاء الاصطناعي.", ErrorCode.InternalServerError);
				}

				// AI service might return markdown JSON block, clean it up
				var jsonStr = aiResult.Trim();
				if (jsonStr.StartsWith("```json", StringComparison.OrdinalIgnoreCase))
				{
					jsonStr = jsonStr.Substring(7);
					if (jsonStr.EndsWith("```"))
					{
						jsonStr = jsonStr.Substring(0, jsonStr.Length - 3);
					}
				}

				var options = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };
				var responseData = JsonSerializer.Deserialize<GenerateWeeklyReflectionResponse>(jsonStr.Trim(), options);

				if (responseData == null)
				{
					_logger.LogError("Failed to deserialize AI response into GenerateWeeklyReflectionResponse.");
					return RequestResult<GenerateWeeklyReflectionResponse>.Failure(null!, "فشل في معالجة رد خدمة الذكاء الاصطناعي.", ErrorCode.InternalServerError);
				}

				return RequestResult<GenerateWeeklyReflectionResponse>.Success(responseData, "تم إنشاء التقرير الأسبوعي بنجاح.");
			}
			catch (Exception ex)
			{
				_logger.LogError(ex, "Error occurred while generating weekly reflection.");
				return RequestResult<GenerateWeeklyReflectionResponse>.Failure(null!, "حدث خطأ داخلي أثناء إنشاء التقرير الأسبوعي.", ErrorCode.InternalServerError);
			}
		}
	}
}
