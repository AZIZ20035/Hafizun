namespace Hafizun.Features.Recitation.Asr
{
	public sealed class AsrServerEvent
	{
		public required string Type { get; init; }
		public string? Text { get; init; }
		public string? Message { get; init; }
		public string? RawJson { get; init; }
	}
}
