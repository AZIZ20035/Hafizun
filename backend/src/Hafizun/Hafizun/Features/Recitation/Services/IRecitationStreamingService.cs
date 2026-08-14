namespace Hafizun.Features.Recitation.Services
{
	public interface IRecitationStreamingService
	{
		Task StartStreamingAsync(
			string sessionId,
			CancellationToken cancellationToken = default);

		Task SendAudioChunkAsync(
			string sessionId,
			ReadOnlyMemory<byte> audio,
			CancellationToken cancellationToken = default);

		/// <summary>
		/// User pressed Stop — send ASR stop/flush. Keep the WebSocket open for the next take.
		/// </summary>
		Task StopTakeAsync(
			string sessionId,
			CancellationToken cancellationToken = default);

		/// <summary>
		/// Leave session / disconnect — dispose the ASR WebSocket.
		/// </summary>
		Task StopStreamingAsync(
			string sessionId,
			CancellationToken cancellationToken = default);
	}
}
