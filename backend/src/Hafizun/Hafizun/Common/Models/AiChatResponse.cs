using System.Text.Json.Serialization;

namespace Hafizun.Common.Models
{
    public sealed class AiChatResponse
    {
        [JsonPropertyName("request_id")]
        public string? RequestId { get; init; }

        [JsonPropertyName("model_id")]
        public string? ModelId { get; init; }

        [JsonPropertyName("output_text")]
        public string? OutputText { get; init; }

        [JsonPropertyName("usage")]
        public AiUsageResponse? Usage { get; init; }

        [JsonPropertyName("estimated_cost_usd")]
        public string? EstimatedCostUsd { get; init; }

        [JsonPropertyName("actual_cost_usd")]
        public string? ActualCostUsd { get; init; }

        [JsonPropertyName("status")]
        public string? Status { get; init; }
    }

    public sealed class AiUsageResponse
    {
        [JsonPropertyName("input_tokens")]
        public int InputTokens { get; init; }

        [JsonPropertyName("output_tokens")]
        public int OutputTokens { get; init; }

        [JsonPropertyName("total_tokens")]
        public int TotalTokens { get; init; }
    }
}
