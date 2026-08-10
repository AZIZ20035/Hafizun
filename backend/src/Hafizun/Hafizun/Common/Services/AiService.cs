using Hafizun.Common.Contracts;
using Hafizun.Common.Models;
using Hafizun.Common.Options;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using System;
using System.Collections.Generic;
using System.Net.Http;
using System.Net.Http.Json;
using System.Threading;
using System.Threading.Tasks;

namespace Hafizun.Common.Services
{
    public sealed class AiService : IAiService
    {
        private readonly HttpClient _httpClient;
        private readonly AiOptions _options;
        private readonly ILogger<AiService> _logger;

        public AiService(HttpClient httpClient, IOptions<AiOptions> options, ILogger<AiService> logger)
        {
            _httpClient = httpClient ?? throw new ArgumentNullException(nameof(httpClient));
            _options = options?.Value ?? throw new ArgumentNullException(nameof(options));
            _logger = logger ?? throw new ArgumentNullException(nameof(logger));
        }

        public async Task<string> GenerateAsync(
            string prompt,
            string? systemPrompt = null,
            int maxTokens = 300,
            CancellationToken cancellationToken = default)
        {
            if (string.IsNullOrWhiteSpace(prompt))
            {
                throw new ArgumentException("Prompt cannot be null or empty.", nameof(prompt));
            }

            if (string.IsNullOrWhiteSpace(_options.ApiKey))
            {
                _logger.LogError("SBG_API_KEY is not configured.");
                throw new InvalidOperationException("Missing SBG_API_KEY. Configure it as an environment variable or in options.");
            }

            var requestBody = new AiChatRequest
            {
                ModelId = _options.ModelId,
                SystemPrompt = systemPrompt,
                MaxTokens = maxTokens,
                Messages = new List<AiChatMessage>
                {
                    new() { Role = "user", Content = prompt }
                }
            };

            try
            {
                _logger.LogInformation("Sending chat request to AI model: {ModelId}", _options.ModelId);

                var response = await _httpClient.PostAsJsonAsync(
                    "student/chat", 
                    requestBody, 
                    cancellationToken);

                if (!response.IsSuccessStatusCode)
                {
                    var errorContent = await response.Content.ReadAsStringAsync(cancellationToken);
                    _logger.LogError("AI service returned error status {StatusCode}. Response: {Response}", response.StatusCode, errorContent);
                    response.EnsureSuccessStatusCode();
                }

                var apiResponse = await response.Content.ReadFromJsonAsync<AiChatResponse>(
                    cancellationToken: cancellationToken);

                if (apiResponse == null)
                {
                    _logger.LogError("Failed to deserialize response from AI service.");
                    throw new InvalidOperationException("Invalid or empty response from AI service.");
                }

                if (string.IsNullOrEmpty(apiResponse.OutputText))
                {
                    _logger.LogError("AI service response output_text is null or empty. Request ID: {RequestId}", apiResponse.RequestId);
                    throw new InvalidOperationException("AI service returned an empty output.");
                }

                _logger.LogInformation("Successfully received AI response. Input tokens: {InputTokens}, Output tokens: {OutputTokens}",
                    apiResponse.Usage?.InputTokens ?? 0, apiResponse.Usage?.OutputTokens ?? 0);

                return apiResponse.OutputText;
            }
            catch (Exception ex) when (ex is not InvalidOperationException && ex is not ArgumentException)
            {
                _logger.LogError(ex, "Error occurred while calling AI service.");
                throw;
            }
        }
    }
}
