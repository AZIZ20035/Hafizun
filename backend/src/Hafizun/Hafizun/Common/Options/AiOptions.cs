using System;

namespace Hafizun.Common.Options
{
    public sealed class AiOptions
    {
        public const string SectionName = "AiOptions";

        public string BaseUrl { get; set; } = "http://apiaccess.iti.net.eg/api/v1";
        public string ModelId { get; set; } = "deepseek.v3.2";

        /// <summary>Read from the SBG_API_KEY environment variable.</summary>
        public string ApiKey { get; set; } = Environment.GetEnvironmentVariable("SBG_API_KEY") ?? string.Empty;
    }
}
