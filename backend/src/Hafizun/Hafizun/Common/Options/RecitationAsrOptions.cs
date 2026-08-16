namespace Hafizun.Common.Options
{
	public class RecitationAsrOptions
	{
		public const string SectionName = "RecitationAsr";

		public string BaseUrl { get; set; } =
            "ws://localhost:8000";

		public string Path { get; set; } = "/v1/ws/transcribe";

		public string Model { get; set; } = "turbo";

		public string Preset { get; set; } = "low_latency";

		public string Encoding { get; set; } = "pcm_f32le";

		public int SampleRate { get; set; } = 16000;

		/// <summary>Linear gain sent in Python config (optional).</summary>
		public double Gain { get; set; } = 1.0;

		public int HandshakeTimeoutSeconds { get; set; } = 15;

		/// <summary>Keepalive ping interval to Python (seconds).</summary>
		public int PingIntervalSeconds { get; set; } = 20;

		/// <summary>Max accepted PCM chunk size from SignalR (bytes). Must be divisible by 4.</summary>
		public int MaxPcmChunkBytes { get; set; } = 128 * 1024;
	}
}
