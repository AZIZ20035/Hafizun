using Hafizun.Common.Options;
using Hafizun.Features.FreeRecitation.Models;
using Hafizun.Features.FreeRecitation.SessionStore;
using Hafizun.Features.Recitation.Asr;
using Hafizun.Features.Recitation.Hubs;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Options;

namespace Hafizun.Features.Recitation.Services
{
	public class RecitationStreamingService : IRecitationStreamingService
	{
		private readonly IRecitationSessionStore sessionStore;
		private readonly IPythonAsrClientFactory factory;
		private readonly IHubContext<RecitationHub> hubContext;
		private readonly RecitationAsrOptions options;
		private readonly ILogger<RecitationStreamingService> logger;

		public RecitationStreamingService(
			IRecitationSessionStore sessionStore,
			IPythonAsrClientFactory factory,
			IHubContext<RecitationHub> hubContext,
			IOptions<RecitationAsrOptions> options,
			ILogger<RecitationStreamingService> logger)
		{
			this.sessionStore = sessionStore;
			this.factory = factory;
			this.hubContext = hubContext;
			this.options = options.Value;
			this.logger = logger;
		}

		public async Task StartStreamingAsync(string sessionId, CancellationToken cancellationToken = default)
		{
			var session = await sessionStore.GetAsync(sessionId)
				?? throw new InvalidOperationException($"Session with ID {sessionId} not found.");

			if (session.AsrClient is not null && session.AsrClient.IsConnected)
			{
				WireMessageHandler(session);
				return;
			}

			await ReplaceAsrClientAsync(session, cancellationToken);
		}

		public async Task SendAudioChunkAsync(
			string sessionId,
			ReadOnlyMemory<byte> audio,
			CancellationToken cancellationToken = default)
		{
			ValidatePcmChunk(audio);

			var session = await sessionStore.GetAsync(sessionId)
				?? throw new InvalidOperationException($"Session with ID {sessionId} not found.");

			if (session.AsrClient is null || !session.AsrClient.IsConnected)
			{
				logger.LogWarning("ASR socket dead for session {SessionId}; reconnecting.", sessionId);
				await ReplaceAsrClientAsync(session, cancellationToken);
			}

			try
			{
				await session.AsrClient!.SendPcmAsync(audio, cancellationToken);
				logger.LogInformation(
					"ASP forwarded audio to Python: session={SessionId}, bytes={ByteCount}, asrSession={AsrSessionId}",
					sessionId,
					audio.Length,
					session.AsrSessionId);
			}
			catch (Exception ex)
			{
				logger.LogWarning(ex, "PCM send failed for session {SessionId}; reconnecting once.", sessionId);
				await ReplaceAsrClientAsync(session, cancellationToken);
				await session.AsrClient!.SendPcmAsync(audio, cancellationToken);
				logger.LogInformation(
					"ASP forwarded audio to Python after reconnect: session={SessionId}, bytes={ByteCount}",
					sessionId,
					audio.Length);
			}
		}

		public async Task StopStreamingAsync(string sessionId, CancellationToken cancellationToken = default)
		{
			var session = await sessionStore.GetAsync(sessionId);
			if (session is null)
				return;

			await DisposeAsrClientAsync(session, cancellationToken);
			await sessionStore.UpdateAsync(session);
		}

		private async Task ReplaceAsrClientAsync(SessionState session, CancellationToken cancellationToken)
		{
			await DisposeAsrClientAsync(session, cancellationToken);

			var client = factory.Create();
			await client.ConnectAndHandshakeAsync(cancellationToken);

			session.AsrClient = client;
			session.AsrSessionId = client.SessionId;
			WireMessageHandler(session);
			await sessionStore.UpdateAsync(session);

			logger.LogInformation(
				"ASR connected for session {SessionId} (pythonSessionId={AsrSessionId}).",
				session.SessionId,
				session.AsrSessionId);
		}

		private void WireMessageHandler(SessionState session)
		{
			if (session.AsrClient is null)
				return;

			if (session.AsrMessageHandler is not null)
			{
				session.AsrClient.MessageReceived -= session.AsrMessageHandler;
			}

			var sessionId = session.SessionId;
			Func<AsrServerEvent, CancellationToken, Task> handler = async (evt, ct) =>
			{
				var current = await sessionStore.GetAsync(sessionId);
				if (current is not null && !string.IsNullOrEmpty(evt.Text))
				{
					current.LastTranscript = evt.Text;
				}

				switch (evt.Type)
				{
					case "partial":
						logger.LogInformation(
							"Python → ASP partial: session={SessionId}, text={Text}",
							sessionId,
							evt.Text);
						await hubContext.Clients.Group(sessionId)
							.SendAsync("PartialTranscript", evt.Text ?? string.Empty, ct);
						break;
					case "final":
						logger.LogInformation(
							"Python → ASP final: session={SessionId}, text={Text}",
							sessionId,
							evt.Text);
						await hubContext.Clients.Group(sessionId)
							.SendAsync("FinalTranscript", evt.Text ?? string.Empty, ct);
						break;
					case "error":
						logger.LogWarning(
							"Python → ASP error: session={SessionId}, message={Message}",
							sessionId,
							evt.Message ?? evt.RawJson);
						await hubContext.Clients.Group(sessionId)
							.SendAsync("AsrError", evt.Message ?? evt.RawJson ?? "ASR error", ct);
						break;
					case "session_end":
						logger.LogInformation("Python → ASP session_end: session={SessionId}", sessionId);
						await hubContext.Clients.Group(sessionId)
							.SendAsync("AsrSessionEnd", ct);
						break;
				}
			};

			session.AsrMessageHandler = handler;
			session.AsrClient.MessageReceived += handler;
		}

		private async Task DisposeAsrClientAsync(SessionState session, CancellationToken cancellationToken)
		{
			var client = session.AsrClient;
			var handler = session.AsrMessageHandler;
			session.AsrClient = null;
			session.AsrSessionId = null;
			session.AsrMessageHandler = null;

			if (client is null)
				return;

			if (handler is not null)
			{
				client.MessageReceived -= handler;
			}

			try
			{
				await client.StopAsync(cancellationToken);
			}
			catch (Exception ex)
			{
				logger.LogDebug(ex, "ASR stop failed during cleanup.");
			}

			try
			{
				await client.DisposeAsync();
			}
			catch (Exception ex)
			{
				logger.LogDebug(ex, "ASR dispose failed during cleanup.");
			}
		}

		private void ValidatePcmChunk(ReadOnlyMemory<byte> audio)
		{
			if (audio.Length == 0)
				throw new ArgumentException("Audio chunk is empty.");

			if (audio.Length % 4 != 0)
			{
				throw new ArgumentException(
					"Audio must be pcm_f32le (float32 little-endian). Byte length must be divisible by 4.");
			}

			if (audio.Length > options.MaxPcmChunkBytes)
			{
				throw new ArgumentException(
					$"Audio chunk too large ({audio.Length} bytes). Max is {options.MaxPcmChunkBytes} bytes.");
			}
		}
	}
}
