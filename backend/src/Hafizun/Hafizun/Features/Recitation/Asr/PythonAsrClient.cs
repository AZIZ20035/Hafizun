using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using Hafizun.Common.Options;
using Microsoft.Extensions.Options;

namespace Hafizun.Features.Recitation.Asr
{
	public sealed class PythonAsrClient : IPythonAsrClient
	{
		private readonly ClientWebSocket _ws = new();
		private readonly RecitationAsrOptions _options;
		private readonly Uri _url;
		private bool _disposed;

		public PythonAsrClient(IOptions<RecitationAsrOptions> options)
		{
			_options = options.Value;
			_url = new Uri(
				$"{_options.BaseUrl.TrimEnd('/')}{_options.Path}" +
				$"?model={Uri.EscapeDataString(_options.Model)}" +
				$"&preset={Uri.EscapeDataString(_options.Preset)}");
		}

		public string? SessionId { get; private set; }

		public async Task ConnectAndHandshakeAsync(CancellationToken cancellationToken = default)
		{
			using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
			timeoutCts.CancelAfter(TimeSpan.FromSeconds(_options.HandshakeTimeoutSeconds));
			var ct = timeoutCts.Token;

			try
			{
				await _ws.ConnectAsync(_url, ct);

				await SendJsonAsync(new
				{
					type = "config",
					encoding = _options.Encoding,
					sample_rate = _options.SampleRate
				}, ct);

				await SendJsonAsync(new { type = "start" }, ct);

				while (_ws.State == WebSocketState.Open)
				{
					var message = await ReceiveJsonAsync(ct);
					if (message.GetProperty("type").GetString() == "session_ready")
					{
						SessionId = message.GetProperty("session_id").GetString();
                        return;
					}
				}

				throw new InvalidOperationException("WebSocket closed before session_ready.");
			}
			catch
			{
				await DisposeAsync();
				throw;
			}
		}

		public async Task SendPcmAsync(ReadOnlyMemory<byte> pcmFloat32Le, CancellationToken cancellationToken = default)
		{
			await _ws.SendAsync(pcmFloat32Le, WebSocketMessageType.Binary, endOfMessage: true, cancellationToken);
		}

		public async Task StopAsync(CancellationToken cancellationToken = default)
		{
			await SendJsonAsync(new { type = "stop" }, cancellationToken);
		}

		public async Task CloseAsync()
		{
			if (_ws.State is WebSocketState.Open or WebSocketState.CloseReceived)
			{
				await _ws.CloseAsync(WebSocketCloseStatus.NormalClosure, "done", CancellationToken.None);
			}
		}

		private async Task SendJsonAsync(object payload, CancellationToken ct)
		{
			var bytes = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(payload));
			await _ws.SendAsync(bytes, WebSocketMessageType.Text, endOfMessage: true, ct);
		}

		private async Task<JsonElement> ReceiveJsonAsync(CancellationToken ct)
		{
			var buffer = new byte[8 * 1024];
			using var ms = new MemoryStream();
			WebSocketReceiveResult result;
			do
			{
				result = await _ws.ReceiveAsync(buffer, ct);
				if (result.MessageType == WebSocketMessageType.Close)
					throw new InvalidOperationException("Python closed the WebSocket.");
				ms.Write(buffer, 0, result.Count);
			} while (!result.EndOfMessage);

			return JsonDocument.Parse(ms.ToArray()).RootElement.Clone();
		}

		public async ValueTask DisposeAsync()
		{
			if (_disposed)
			{
				return;
			}

			_disposed = true;

			try
			{
				await CloseAsync();
			}
			catch
			{
				// Ignore close failures during dispose.
			}
			finally
			{
				_ws.Dispose();
			}
		}
	}
}
