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

		public int HandshakeTimeoutSeconds { get; set; } = 15;
	}
}
