using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using Hafizun.Common.Options;
using Microsoft.Extensions.Options;

namespace Hafizun.Features.Recitation.Asr
{
	public sealed class PythonAsrClient : IPythonAsrClient
	{
		private static readonly JsonSerializerOptions JsonOptions = new()
		{
			PropertyNameCaseInsensitive = true
		};

		private readonly ClientWebSocket _ws = new();
		private readonly RecitationAsrOptions _options;
		private readonly Uri _url;
		private readonly SemaphoreSlim _sendLock = new(1, 1);
		private readonly object _lifecycleLock = new();

		private CancellationTokenSource? _loopCts;
		private Task? _receiveLoopTask;
		private Task? _pingLoopTask;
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

		public bool IsConnected =>
			!_disposed && _ws.State == WebSocketState.Open;

		public event Func<AsrServerEvent, CancellationToken, Task>? MessageReceived;

		public async Task ConnectAndHandshakeAsync(CancellationToken cancellationToken = default)
		{
			ThrowIfDisposed();

			using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
			timeoutCts.CancelAfter(TimeSpan.FromSeconds(_options.HandshakeTimeoutSeconds));
			var ct = timeoutCts.Token;

			try
			{
				await _ws.ConnectAsync(_url, ct);

				await SendJsonUnlockedAsync(new
				{
					type = "config",
					encoding = _options.Encoding,
					sample_rate = _options.SampleRate
				}, ct);

				await SendJsonUnlockedAsync(new { type = "start" }, ct);

				while (_ws.State == WebSocketState.Open)
				{
					var message = await ReceiveJsonAsync(ct);
					var type = message.GetProperty("type").GetString();

					if (type == "session_ready")
					{
						SessionId = message.GetProperty("session_id").GetString();
						StartBackgroundLoops();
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
			ThrowIfDisposed();
			EnsureConnected();

			if (pcmFloat32Le.Length == 0)
				return;

			if (pcmFloat32Le.Length % 4 != 0)
			{
				throw new ArgumentException(
					"PCM chunk must be pcm_f32le (byte length divisible by 4).",
					nameof(pcmFloat32Le));
			}

			await _sendLock.WaitAsync(cancellationToken);
			try
			{
				EnsureConnected();
				await _ws.SendAsync(pcmFloat32Le, WebSocketMessageType.Binary, endOfMessage: true, cancellationToken);
			}
			finally
			{
				_sendLock.Release();
			}
		}

		public async Task StopAsync(CancellationToken cancellationToken = default)
		{
			if (!IsConnected)
				return;

			try
			{
				await SendJsonAsync(new { type = "stop" }, cancellationToken);
			}
			catch
			{
				// Best-effort logical stop.
			}
		}

		public async Task PingAsync(CancellationToken cancellationToken = default)
		{
			if (!IsConnected)
				return;

			await SendJsonAsync(new { type = "ping" }, cancellationToken);
		}

		public async Task CloseAsync()
		{
			if (_ws.State is WebSocketState.Open or WebSocketState.CloseReceived)
			{
				try
				{
					await _ws.CloseAsync(WebSocketCloseStatus.NormalClosure, "done", CancellationToken.None);
				}
				catch
				{
					// Ignore close races.
				}
			}
		}

		public async ValueTask DisposeAsync()
		{
			lock (_lifecycleLock)
			{
				if (_disposed)
					return;
				_disposed = true;
			}

			try
			{
				_loopCts?.Cancel();
			}
			catch
			{
				// ignore
			}

			try
			{
				if (_receiveLoopTask is not null)
					await Task.WhenAny(_receiveLoopTask, Task.Delay(2000));
				if (_pingLoopTask is not null)
					await Task.WhenAny(_pingLoopTask, Task.Delay(2000));
			}
			catch
			{
				// ignore
			}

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
				_sendLock.Dispose();
				_loopCts?.Dispose();
			}
		}

		private void StartBackgroundLoops()
		{
			_loopCts = new CancellationTokenSource();
			var ct = _loopCts.Token;
			_receiveLoopTask = Task.Run(() => ReceiveLoopAsync(ct), ct);
			_pingLoopTask = Task.Run(() => PingLoopAsync(ct), ct);
		}

		private async Task ReceiveLoopAsync(CancellationToken ct)
		{
			try
			{
				while (!ct.IsCancellationRequested && _ws.State == WebSocketState.Open)
				{
					var message = await ReceiveJsonAsync(ct);
					var type = message.GetProperty("type").GetString() ?? string.Empty;

					if (type is "pong" or "config_applied" or "session_ready" or "metrics" or "audio_metrics" or "info" or "vad")
					{
						// Keepalive / telemetry — no FE push required.
						continue;
					}

					string? text = null;
					if (message.TryGetProperty("text", out var textProp) && textProp.ValueKind == JsonValueKind.String)
						text = textProp.GetString();

					string? errMessage = null;
					if (message.TryGetProperty("message", out var msgProp) && msgProp.ValueKind == JsonValueKind.String)
						errMessage = msgProp.GetString();

					var evt = new AsrServerEvent
					{
						Type = type,
						Text = text,
						Message = errMessage,
						RawJson = message.GetRawText()
					};

					var handlers = MessageReceived;
					if (handlers is not null)
					{
						await handlers.Invoke(evt, ct);
					}
				}
			}
			catch (OperationCanceledException) when (ct.IsCancellationRequested)
			{
				// Normal shutdown.
			}
			catch (Exception)
			{
				// Receive loop ended (socket closed or protocol error).
			}
		}

		private async Task PingLoopAsync(CancellationToken ct)
		{
			var interval = TimeSpan.FromSeconds(Math.Max(5, _options.PingIntervalSeconds));
			try
			{
				while (!ct.IsCancellationRequested)
				{
					await Task.Delay(interval, ct);
					if (!IsConnected)
						break;

					try
					{
						await PingAsync(ct);
					}
					catch
					{
						break;
					}
				}
			}
			catch (OperationCanceledException) when (ct.IsCancellationRequested)
			{
				// Normal shutdown.
			}
		}

		private async Task SendJsonAsync(object payload, CancellationToken ct)
		{
			await _sendLock.WaitAsync(ct);
			try
			{
				EnsureConnected();
				await SendJsonUnlockedAsync(payload, ct);
			}
			finally
			{
				_sendLock.Release();
			}
		}

		private async Task SendJsonUnlockedAsync(object payload, CancellationToken ct)
		{
			var bytes = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(payload, JsonOptions));
			await _ws.SendAsync(bytes, WebSocketMessageType.Text, endOfMessage: true, ct);
		}

		private async Task<JsonElement> ReceiveJsonAsync(CancellationToken ct)
		{
			var buffer = new byte[16 * 1024];
			using var ms = new MemoryStream();
			WebSocketReceiveResult result;
			do
			{
				result = await _ws.ReceiveAsync(buffer, ct);
				if (result.MessageType == WebSocketMessageType.Close)
					throw new InvalidOperationException("Python closed the WebSocket.");

				if (result.MessageType == WebSocketMessageType.Binary)
				{
					// Unexpected binary from server — skip bytes but keep loop alive.
					continue;
				}

				ms.Write(buffer, 0, result.Count);
			} while (!result.EndOfMessage);

			if (ms.Length == 0)
				return JsonDocument.Parse("{}").RootElement.Clone();

			return JsonDocument.Parse(ms.ToArray()).RootElement.Clone();
		}

		private void EnsureConnected()
		{
			if (!IsConnected)
				throw new InvalidOperationException("Python ASR WebSocket is not connected.");
		}

		private void ThrowIfDisposed()
		{
			ObjectDisposedException.ThrowIf(_disposed, this);
		}
	}
}
