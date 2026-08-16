using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using System.Threading.Channels;
using Hafizun.Common.Options;
using Microsoft.Extensions.Logging;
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
		private readonly ILogger<PythonAsrClient> _logger;
		private readonly Uri _url;
		private readonly SemaphoreSlim _sendLock = new(1, 1);
		private readonly object _lifecycleLock = new();
		private readonly Channel<AsrServerEvent> _eventChannel = Channel.CreateUnbounded<AsrServerEvent>(
			new UnboundedChannelOptions
			{
				SingleReader = true,
				SingleWriter = true,
				AllowSynchronousContinuations = false
			});

		private CancellationTokenSource? _loopCts;
		private Task? _receiveLoopTask;
		private Task? _dispatchLoopTask;
		private Task? _pingLoopTask;
		private TaskCompletionSource<bool>? _sessionReadyTcs;
		private bool _disposed;

		public PythonAsrClient(IOptions<RecitationAsrOptions> options, ILogger<PythonAsrClient> logger)
		{
			_options = options.Value;
			_logger = logger;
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

				// Match /v1/protocol frontend_quickstart:
				// onopen → config → start, then wait for session_ready before PCM.
				_sessionReadyTcs = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
				StartBackgroundLoops();

				await SendJsonAsync(new
				{
					type = "config",
					encoding = _options.Encoding,
					sample_rate = _options.SampleRate,
					gain = _options.Gain,
					preset = _options.Preset
				}, ct);

				await SendJsonAsync(new { type = "start" }, ct);

				await _sessionReadyTcs.Task.WaitAsync(ct);

				if (_ws.State != WebSocketState.Open)
					throw new InvalidOperationException("WebSocket closed before session_ready.");

				_logger.LogInformation(
					"ASR handshake ok: session={AsrSessionId}, encoding={Encoding}, rate={SampleRate}",
					SessionId,
					_options.Encoding,
					_options.SampleRate);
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

		public async Task StartAsync(CancellationToken cancellationToken = default)
		{
			ThrowIfDisposed();
			EnsureConnected();
			await SendJsonAsync(new { type = "start" }, cancellationToken);
		}

		public async Task FlushAsync(CancellationToken cancellationToken = default)
		{
			ThrowIfDisposed();
			EnsureConnected();
			await SendJsonAsync(new { type = "flush" }, cancellationToken);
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
				_eventChannel.Writer.TryComplete();
			}
			catch
			{
				// ignore
			}

			try
			{
				if (_receiveLoopTask is not null)
					await Task.WhenAny(_receiveLoopTask, Task.Delay(2000));
				if (_dispatchLoopTask is not null)
					await Task.WhenAny(_dispatchLoopTask, Task.Delay(2000));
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
			_dispatchLoopTask = Task.Run(() => DispatchLoopAsync(ct), ct);
			_pingLoopTask = Task.Run(() => PingLoopAsync(ct), ct);
		}

		private async Task ReceiveLoopAsync(CancellationToken ct)
		{
			try
			{
				while (!ct.IsCancellationRequested && _ws.State == WebSocketState.Open)
				{
					var message = await ReceiveJsonAsync(ct);
					if (!message.TryGetProperty("type", out var typeProp))
						continue;

					var type = typeProp.GetString() ?? string.Empty;

					if (type == "session_ready")
					{
						SessionId = message.TryGetProperty("session_id", out var sid)
							? sid.GetString()
							: null;
						_sessionReadyTcs?.TrySetResult(true);
						continue;
					}

					if (type is "pong" or "config_applied" or "metrics" or "audio_metrics")
						continue;

					if (type == "info")
					{
						_logger.LogDebug(
							"ASR info: {Info}",
							message.TryGetProperty("event", out var ev) ? ev.GetString() : message.GetRawText());
						continue;
					}

					var evt = ParseServerEvent(type, message);

					if (type == "final"
					    && string.Equals(evt.Reason, "word_stable", StringComparison.OrdinalIgnoreCase))
					{
						_logger.LogDebug(
							"ASR word_stable: text={Text}, stable_len={StableLen}, incremental={Incremental}",
							evt.Text,
							(evt.StableText ?? evt.Stable)?.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length ?? 0,
							evt.Incremental);
					}
					else if (type == "error")
					{
						_logger.LogWarning("ASR error event: {Message}", evt.Message ?? evt.RawJson);
					}

					if (!await _eventChannel.Writer.WaitToWriteAsync(ct))
						break;

					await _eventChannel.Writer.WriteAsync(evt, ct);
				}
			}
			catch (OperationCanceledException) when (ct.IsCancellationRequested)
			{
				// Normal shutdown.
			}
			catch (Exception ex)
			{
				_logger.LogWarning(ex, "ASR receive loop ended.");
				_sessionReadyTcs?.TrySetException(ex);
			}
			finally
			{
				_eventChannel.Writer.TryComplete();
			}
		}

		/// <summary>
		/// Ordered dispatch so WS receive never blocks on SignalR / comparison work.
		/// </summary>
		private async Task DispatchLoopAsync(CancellationToken ct)
		{
			try
			{
				await foreach (var evt in _eventChannel.Reader.ReadAllAsync(ct))
				{
					var handlers = MessageReceived;
					if (handlers is null)
						continue;

					try
					{
						await handlers.Invoke(evt, ct);
					}
					catch (OperationCanceledException) when (ct.IsCancellationRequested)
					{
						break;
					}
					catch (Exception ex)
					{
						_logger.LogWarning(ex, "ASR event handler failed: type={Type}", evt.Type);
					}
				}
			}
			catch (OperationCanceledException) when (ct.IsCancellationRequested)
			{
				// Normal shutdown.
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

		private static AsrServerEvent ParseServerEvent(string type, JsonElement message)
		{
			static string? GetString(JsonElement el, string name)
			{
				if (!el.TryGetProperty(name, out var prop) || prop.ValueKind != JsonValueKind.String)
					return null;
				return prop.GetString();
			}

			static bool? GetBool(JsonElement el, string name)
			{
				if (!el.TryGetProperty(name, out var prop))
					return null;
				return prop.ValueKind switch
				{
					JsonValueKind.True => true,
					JsonValueKind.False => false,
					JsonValueKind.Number when prop.TryGetInt32(out var n) => n switch
					{
						0 => false,
						1 => true,
						_ => null
					},
					JsonValueKind.String => prop.GetString()?.Trim().ToLowerInvariant() switch
					{
						"true" or "1" or "yes" => true,
						"false" or "0" or "no" => false,
						_ => null
					},
					_ => null
				};
			}

			static int? GetInt(JsonElement el, string name)
			{
				if (!el.TryGetProperty(name, out var prop))
					return null;
				if (prop.ValueKind == JsonValueKind.Number && prop.TryGetInt32(out var n))
					return n;
				return null;
			}

			static double? GetDouble(JsonElement el, string name)
			{
				if (!el.TryGetProperty(name, out var prop))
					return null;
				if (prop.ValueKind == JsonValueKind.Number && prop.TryGetDouble(out var d))
					return d;
				return null;
			}

			var words = new List<AsrWordToken>();
			if (message.TryGetProperty("words", out var wordsProp) && wordsProp.ValueKind == JsonValueKind.Array)
			{
				foreach (var wordEl in wordsProp.EnumerateArray())
				{
					words.Add(new AsrWordToken
					{
						Text = GetString(wordEl, "text") ?? string.Empty,
						State = GetString(wordEl, "state") ?? string.Empty
					});
				}
			}

			return new AsrServerEvent
			{
				Type = type,
				Text = GetString(message, "text"),
				Message = GetString(message, "message") ?? GetString(message, "hint"),
				Stable = GetString(message, "stable"),
				StableText = GetString(message, "stable_text"),
				Hypothesis = GetString(message, "hypothesis"),
				NewText = GetString(message, "new_text"),
				Reason = GetString(message, "reason"),
				Incremental = GetBool(message, "incremental"),
				UtteranceComplete = GetBool(message, "utterance_complete"),
				WordIndex = GetInt(message, "word_index"),
				VadEvent = type == "vad" ? GetString(message, "event") : null,
				Held = GetBool(message, "held"),
				Streaming = GetBool(message, "streaming"),
				Repeat = GetBool(message, "repeat"),
				Chunk = GetBool(message, "chunk"),
				ChunkWords = GetInt(message, "chunk_words"),
				LatencyMs = GetDouble(message, "latency_ms"),
				AsrMs = GetDouble(message, "asr_ms"),
				QuranAligned = GetBool(message, "quran_aligned"),
				MatchScore = GetDouble(message, "match_score"),
				Coverage = GetDouble(message, "coverage"),
				Surah = GetInt(message, "surah"),
				Ayah = GetInt(message, "ayah"),
				SurahName = GetString(message, "surah_name"),
				CanonicalAyah = GetString(message, "canonical_ayah"),
				Words = words,
				RawJson = message.GetRawText()
			};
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
			var buffer = new byte[64 * 1024];

			while (_ws.State == WebSocketState.Open)
			{
				using var ms = new MemoryStream();
				WebSocketReceiveResult result;
				do
				{
					result = await _ws.ReceiveAsync(buffer, ct);
					if (result.MessageType == WebSocketMessageType.Close)
						throw new InvalidOperationException("Python closed the WebSocket.");

					if (result.MessageType == WebSocketMessageType.Binary)
					{
						// Server should only send JSON text — drain binary frames and keep reading.
						continue;
					}

					ms.Write(buffer, 0, result.Count);
				} while (!result.EndOfMessage);

				if (result.MessageType != WebSocketMessageType.Text || ms.Length == 0)
					continue;

				return JsonDocument.Parse(ms.ToArray()).RootElement.Clone();
			}

			throw new InvalidOperationException("Python ASR WebSocket is not connected.");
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
