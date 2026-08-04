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

		/// <summary>
		/// Start (or restart) a segment on an already-open socket after silence/stop.
		/// </summary>
		Task StartAsync(CancellationToken cancellationToken = default);

		/// <summary>Force finalize current ASR buffer without closing the socket.</summary>
		Task FlushAsync(CancellationToken cancellationToken = default);

		Task StopAsync(CancellationToken cancellationToken = default);

		Task PingAsync(CancellationToken cancellationToken = default);

		Task CloseAsync();
	}
}
