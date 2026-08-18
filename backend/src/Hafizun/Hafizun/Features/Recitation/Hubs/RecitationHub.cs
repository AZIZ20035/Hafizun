using System.Buffers.Binary;
using System.Security.Claims;
using Hafizun.Features.FreeRecitation.SessionStore;
using Hafizun.Features.Recitation.Services;
using Hafizun.Features.Recitation.Stores;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace Hafizun.Features.Recitation.Hubs
{
	[Authorize]
	public class RecitationHub : Hub
	{
		private readonly IStreamingConnectionStore connectionStore;
		private readonly IRecitationStreamingService streamingService;
		private readonly IRecitationSessionStore sessionStore;
		private readonly ILogger<RecitationHub> logger;

		public RecitationHub(
			IStreamingConnectionStore connectionStore,
			IRecitationStreamingService streamingService,
			IRecitationSessionStore sessionStore,
			ILogger<RecitationHub> logger)
		{
			this.connectionStore = connectionStore;
			this.streamingService = streamingService;
			this.sessionStore = sessionStore;
			this.logger = logger;
		}

		public async Task StartStreaming(string sessionId)
		{
			await EnsureSessionOwnerAsync(sessionId);
			await streamingService.StartStreamingAsync(sessionId);
			await connectionStore.AddAsync(Context.ConnectionId, sessionId);
			await Groups.AddToGroupAsync(Context.ConnectionId, sessionId);
		}

		/// <summary>
		/// Preferred for JS clients (JSON protocol): send Float32Array / number[] samples.
		/// MUST already be mono pcm float32 @ 16_000 Hz (resample in the browser — ASP does not resample).
		/// </summary>
		public Task SendAudioChunk(float[] samples) =>
			ForwardPcmAsync(Float32ToPcmBytes(samples));

		/// <summary>
		/// Alternative: base64-encoded pcm_f32le bytes (mono @ 16 kHz only).
		/// </summary>
		public Task SendAudioChunkBase64(string base64Pcm)
		{
			if (string.IsNullOrWhiteSpace(base64Pcm))
				throw new HubException("Audio chunk is empty.");

			byte[] audio;
			try
			{
				audio = Convert.FromBase64String(base64Pcm);
			}
			catch (FormatException)
			{
				throw new HubException("Audio chunk must be valid base64 pcm_f32le.");
			}

			return ForwardPcmAsync(audio);
		}

		/// <summary>
		/// User pressed Stop — finalize the continuous take without closing the ASR socket.
		/// </summary>
		public async Task StopStreaming()
		{
			var sessionId = await connectionStore.GetSessionIdAsync(Context.ConnectionId);
			if (sessionId is null)
				return;

			await streamingService.StopTakeAsync(sessionId);
		}

		/// <summary>
		/// Leave the live session — close the ASR WebSocket.
		/// </summary>
		public async Task EndStreaming()
		{
			var sessionId = await connectionStore.GetSessionIdAsync(Context.ConnectionId);
			if (sessionId is null)
				return;

			await streamingService.StopStreamingAsync(sessionId);
			await connectionStore.RemoveAsync(Context.ConnectionId);
			await Groups.RemoveFromGroupAsync(Context.ConnectionId, sessionId);
		}

		public override async Task OnDisconnectedAsync(Exception? exception)
		{
			var sessionId = await connectionStore.GetSessionIdAsync(Context.ConnectionId);
			if (sessionId is not null)
			{
				try
				{
					await streamingService.StopStreamingAsync(sessionId);
				}
				catch (Exception ex)
				{
					logger.LogDebug(ex, "StopStreaming on disconnect failed.");
				}

				await connectionStore.RemoveAsync(Context.ConnectionId);
				try
				{
					await Groups.RemoveFromGroupAsync(Context.ConnectionId, sessionId);
				}
				catch
				{
					// ignore
				}
			}

			if (exception is not null)
			{
				logger.LogWarning(exception, "SignalR disconnected with error.");
			}

			await base.OnDisconnectedAsync(exception);
		}

		private async Task ForwardPcmAsync(byte[] audio)
		{
			if (audio is null || audio.Length == 0)
				throw new HubException("Audio chunk is empty.");

			var sessionId = await connectionStore.GetSessionIdAsync(Context.ConnectionId);
			if (sessionId is null)
				throw new HubException("Streaming session not found. Call StartStreaming first (also after reconnect).");

			await EnsureSessionOwnerAsync(sessionId);

			try
			{
				await streamingService.SendAudioChunkAsync(sessionId, audio);
			}
			catch (ArgumentException ex)
			{
				throw new HubException(ex.Message);
			}
			catch (Exception ex)
			{
				logger.LogError(ex, "SendAudioChunk failed for connection {ConnectionId}", Context.ConnectionId);
				throw new HubException("Failed to forward audio to ASR.");
			}
		}

		private static byte[] Float32ToPcmBytes(float[]? samples)
		{
			if (samples is null || samples.Length == 0)
				throw new HubException("Audio chunk is empty.");

			var bytes = new byte[samples.Length * sizeof(float)];
			for (var i = 0; i < samples.Length; i++)
			{
				BinaryPrimitives.WriteSingleLittleEndian(bytes.AsSpan(i * 4, 4), samples[i]);
			}

			return bytes;
		}

		private async Task EnsureSessionOwnerAsync(string sessionId)
		{
			var userId = Context.User?.FindFirstValue(ClaimTypes.NameIdentifier);
			if (string.IsNullOrEmpty(userId))
				throw new HubException("Unauthorized.");

			var session = await sessionStore.GetAsync(sessionId);
			if (session is null)
				throw new HubException("Session not found.");

			if (!string.Equals(session.UserId, userId, StringComparison.Ordinal))
				throw new HubException("You do not own this session.");
		}
	}
}
