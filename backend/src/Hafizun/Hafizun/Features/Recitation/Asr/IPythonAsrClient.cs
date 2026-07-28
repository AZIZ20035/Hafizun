namespace Hafizun.Features.Recitation.Asr
{
	public interface IPythonAsrClient : IAsyncDisposable
	{
		string? SessionId { get; }

		bool IsConnected { get; }

		/// <summary>Raised for each JSON event from Python after handshake (partial, final, error, ...).</summary>
		event Func<AsrServerEvent, CancellationToken, Task>? MessageReceived;

		Task ConnectAndHandshakeAsync(CancellationToken cancellationToken = default);

		Task SendPcmAsync(ReadOnlyMemory<byte> pcmFloat32Le, CancellationToken cancellationToken = default);

		Task StopAsync(CancellationToken cancellationToken = default);

		Task PingAsync(CancellationToken cancellationToken = default);

		Task CloseAsync();
	}
}
