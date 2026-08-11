using System.Collections.Generic;
using System.Text.Json.Serialization;

namespace Hafizun.Common.Models
{
    public sealed class AiChatRequest
    {
        [JsonPropertyName("model_id")]
        public required string ModelId { get; init; }

        [JsonPropertyName("messages")]
        public required List<AiChatMessage> Messages { get; init; }

        [JsonPropertyName("system_prompt")]
        public string? SystemPrompt { get; init; }

        [JsonPropertyName("max_tokens")]
        public int MaxTokens { get; init; }
    }

    public sealed class AiChatMessage
    {
        [JsonPropertyName("role")]
        public required string Role { get; init; }

        [JsonPropertyName("content")]
        public required string Content { get; init; }
    }
}
