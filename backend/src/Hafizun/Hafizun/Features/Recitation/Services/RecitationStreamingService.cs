using System.Collections.Concurrent;
using System.Threading;
using Hafizun.Common.Options;
using Hafizun.Features.FreeRecitation.Models;
using Hafizun.Features.FreeRecitation.SessionStore;
using Hafizun.Features.Recitation.Asr;
using Hafizun.Features.Recitation.Hubs;
using Hafizun.Features.Recitation.Models;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Options;

namespace Hafizun.Features.Recitation.Services
{
	public class RecitationStreamingService : IRecitationStreamingService
	{
		private readonly IRecitationSessionStore sessionStore;
		private readonly IPythonAsrClientFactory factory;
		private readonly IHubContext<RecitationHub> hubContext;
		private readonly IWordComparisonEngine comparisonEngine;
		private readonly RecitationAsrOptions options;
		private readonly ILogger<RecitationStreamingService> logger;
		private readonly ConcurrentDictionary<string, SemaphoreSlim> _sessionLocks = new();

		public RecitationStreamingService(
			IRecitationSessionStore sessionStore,
			IPythonAsrClientFactory factory,
			IHubContext<RecitationHub> hubContext,
			IWordComparisonEngine comparisonEngine,
			IOptions<RecitationAsrOptions> options,
			ILogger<RecitationStreamingService> logger)
		{
			this.sessionStore = sessionStore;
			this.factory = factory;
			this.hubContext = hubContext;
			this.comparisonEngine = comparisonEngine;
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
				// Same socket: start (or restart) a take after Stop / session_end.
				try
				{
					await session.AsrClient.StartAsync(cancellationToken);
				}
				catch (Exception ex)
				{
					logger.LogWarning(ex, "ASR start failed on existing socket: session={SessionId}", sessionId);
				}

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
			}
			catch (Exception ex)
			{
				logger.LogWarning(ex, "PCM send failed for session {SessionId}; reconnecting once.", sessionId);
				await ReplaceAsrClientAsync(session, cancellationToken);
				await session.AsrClient!.SendPcmAsync(audio, cancellationToken);
			}
		}

		public async Task StopTakeAsync(string sessionId, CancellationToken cancellationToken = default)
		{
			var session = await sessionStore.GetAsync(sessionId);
			if (session?.AsrClient is not { IsConnected: true } asr)
				return;

			try
			{
				// Prefer flush then stop so Python emits the full manual_stop final.
				await asr.FlushAsync(cancellationToken);
			}
			catch (Exception ex)
			{
				logger.LogDebug(ex, "ASR flush failed on StopTake: session={SessionId}", sessionId);
			}

			try
			{
				await asr.StopAsync(cancellationToken);
			}
			catch (Exception ex)
			{
				logger.LogWarning(ex, "ASR stop failed on StopTake: session={SessionId}", sessionId);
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
				var sessionLock = _sessionLocks.GetOrAdd(sessionId, _ => new SemaphoreSlim(1, 1));
				await sessionLock.WaitAsync(ct);
				try
				{
					var current = await sessionStore.GetAsync(sessionId);

					switch (evt.Type)
				{
					case "vad":
					{
						var vadPayload = new VadEventPayload
						{
							Event = evt.VadEvent ?? string.Empty
						};

						await hubContext.Clients.Group(sessionId)
							.SendAsync("VadEvent", vadPayload, ct);

						// Continuous-caption contract: VAD is UI-only.
						// Never clear the live transcript on speech_start / speech_end / scroll /
						// force_cut — pauses do not end the take; only manual_stop does.
						if (string.Equals(evt.VadEvent, "speech_start", StringComparison.OrdinalIgnoreCase))
							logger.LogInformation("Voice start: session={SessionId}", sessionId);
						else if (string.Equals(evt.VadEvent, "speech_end", StringComparison.OrdinalIgnoreCase))
							logger.LogInformation("Voice end: session={SessionId}", sessionId);

						break;
					}
					case "partial":
					{
						// Live growing caption — REPLACE (do not append). Never feed into comparison.
						if (current is not null && !string.IsNullOrEmpty(evt.Text))
							current.LastTranscript = evt.Text;

						var partialPayload = new PartialTranscriptPayload
						{
							Text = evt.Text ?? string.Empty,
							Stable = evt.Stable ?? evt.EffectiveStableText,
							Hypothesis = evt.Hypothesis ?? evt.Text ?? string.Empty,
							Words = evt.Words,
							Held = evt.Held ?? false,
							Streaming = evt.Streaming ?? false
						};

						await hubContext.Clients.Group(sessionId)
							.SendAsync("PartialTranscript", partialPayload, ct);
						break;
					}
					case "stable":
					{
						// UI / redundancy only. Comparison is driven by word_stable (final).
						var locked = evt.Text ?? evt.EffectiveStableText;
						if (current is not null && !string.IsNullOrEmpty(locked))
							current.LastTranscript = locked;

						var stablePayload = new StableTranscriptPayload
						{
							Text = locked ?? string.Empty,
							NewText = evt.NewText ?? string.Empty,
							Incremental = evt.Incremental ?? true,
							Reason = evt.Reason ?? string.Empty,
							ChunkWords = evt.ChunkWords
						};

						await hubContext.Clients.Group(sessionId)
							.SendAsync("StableTranscript", stablePayload, ct);
						break;
					}
					case "final":
					{
						var isUtteranceDone = evt.IsUtteranceCompleteFinal;
						var isWordFinal = evt.IsWordFinal;

						// Word locks: slim caption payload only (no Quran meta).
						// Utterance complete: full payload including optional Quran fields.
						FinalTranscriptPayload finalPayload;
						if (isWordFinal && !isUtteranceDone)
						{
							finalPayload = new FinalTranscriptPayload
							{
								Text = evt.Text ?? string.Empty,
								StableText = evt.EffectiveStableText,
								Reason = evt.Reason ?? "word_stable",
								Incremental = true,
								UtteranceComplete = false,
								IsWordFinal = true,
								WordIndex = evt.WordIndex,
								Repeat = evt.Repeat ?? false,
								Chunk = evt.Chunk
							};
						}
						else
						{
							finalPayload = new FinalTranscriptPayload
							{
								Text = evt.Text ?? string.Empty,
								StableText = evt.EffectiveStableText,
								Reason = evt.Reason ?? string.Empty,
								Incremental = evt.Incremental ?? false,
								UtteranceComplete = isUtteranceDone,
								IsWordFinal = false,
								WordIndex = evt.WordIndex,
								Repeat = evt.Repeat ?? false,
								Chunk = evt.Chunk,
								QuranAligned = evt.QuranAligned,
								MatchScore = evt.MatchScore,
								Coverage = evt.Coverage,
								Surah = evt.Surah,
								Ayah = evt.Ayah,
								SurahName = evt.SurahName,
								CanonicalAyah = evt.CanonicalAyah
							};
						}

						// Caption first — do not wait on comparison for live transcript.
						await hubContext.Clients.Group(sessionId)
							.SendAsync("FinalTranscript", finalPayload, ct);

						if (current is null)
							break;

						if (isWordFinal && !isUtteranceDone)
						{
							if (!LockedSpokenWordAdapter.TryAccept(
								    evt,
								    current.LastAsrWordIndexInUtterance,
								    current.LockedTranscript,
								    out var spoken) ||
							    spoken is null)
								break;

							await OnLockedWordAsync(current, spoken, ct);
						}
						else if (isUtteranceDone)
						{
							if (LockedSpokenWordAdapter.TryAcceptTail(
								    evt,
								    current.LastAsrWordIndexInUtterance,
								    current.LockedTranscript,
								    out var tailSpoken) && tailSpoken is not null)
							{
								await OnLockedWordAsync(current, tailSpoken, ct);
							}

							await OnUtteranceCompleteAsync(current, finalPayload, ct);
						}

						break;
					}
					case "error":
						logger.LogWarning(
							"ASR error: session={SessionId}, message={Message}",
							sessionId,
							evt.Message ?? evt.RawJson);
						await hubContext.Clients.Group(sessionId)
							.SendAsync("AsrError", evt.Message ?? evt.RawJson ?? "ASR error", ct);
						break;
					case "session_end":
						if (current is not null)
						{
							current.LockedTranscript = string.Empty;
							current.SpokenWordsEvaluatedInUtterance = 0;
							current.LastAsrWordIndexInUtterance = -1;
							await sessionStore.UpdateAsync(current);
						}

						await hubContext.Clients.Group(sessionId)
							.SendAsync("AsrSessionEnd", ct);
						break;
					}
				}
				finally
				{
					sessionLock.Release();
				}
			};

			session.AsrMessageHandler = handler;
			session.AsrClient.MessageReceived += handler;
		}

		/// <summary>
		/// Mid-ayah: score one accepted <see cref="LockedSpokenWord"/> and emit FE updates.
		/// </summary>
		private async Task OnLockedWordAsync(
			SessionState session,
			LockedSpokenWord spoken,
			CancellationToken cancellationToken)
		{
			// Commit ASR lock first (monotonic) so phrase-burst duplicates cannot re-enter.
			session.LastAsrWordIndexInUtterance = spoken.WordIndex;
			session.LockedTranscript = spoken.StableText;
			// Sync PartialSpokenText from session.SpokenWords so streaming compound word sub-tokens persist across calls
			SyncPartialSpokenTextFromSession(session);

			var result = comparisonEngine.OnLockedWord(
				session.ExpectedWords,
				session.Cursor,
				spoken);

			if (result.Evaluations.Count == 0)
			{
				await sessionStore.UpdateAsync(session);
				return;
			}

			// Already sorted by wordIndex from the engine — assign sequence for FE paint order.
			foreach (var evaluation in result.Evaluations)
			{
				session.WordStatuses[evaluation.WordIndex] = evaluation.Status;
				session.SpokenWords[evaluation.WordIndex] = evaluation.SpokenWord;
				evaluation.Sequence = ++session.EvaluationSequence;
			}

			session.Cursor = result.NewCursor;
			session.SpokenWordsEvaluatedInUtterance++;
			await sessionStore.UpdateAsync(session);

			// One SignalR message per lock (sorted array) — FE applies in order.
			await hubContext.Clients.Group(session.SessionId)
				.SendAsync("WordEvaluationResult", result.Evaluations, cancellationToken);
		}

		/// <summary>
		/// User Stop / take finalize only — words were already compared via word_stable.
		/// Clears live caption buffers for the next take; keeps the WebSocket open and sends start.
		/// </summary>
		private async Task OnUtteranceCompleteAsync(
			SessionState session,
			FinalTranscriptPayload finalPayload,
			CancellationToken cancellationToken)
		{
			var doneText = !string.IsNullOrWhiteSpace(finalPayload.StableText)
				? finalPayload.StableText
				: finalPayload.Text;

			if (!string.IsNullOrWhiteSpace(doneText))
				session.LastTranscript = doneText;

			// Reset live caption state for the next take (manual_stop only reaches here).
			session.LockedTranscript = string.Empty;
			session.SpokenWordsEvaluatedInUtterance = 0;
			session.LastAsrWordIndexInUtterance = -1;
			await sessionStore.UpdateAsync(session);

			await hubContext.Clients.Group(session.SessionId)
				.SendAsync("UtteranceComplete", finalPayload, cancellationToken);

			// Socket stays open; start a new take on the same connection.
			if (session.AsrClient is { IsConnected: true } asr)
			{
				try
				{
					await asr.StartAsync(cancellationToken);
				}
				catch (Exception ex)
				{
					logger.LogWarning(
						ex,
						"Failed to send start after manual_stop/utterance_complete: session={SessionId}",
						session.SessionId);
				}
			}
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

			_sessionLocks.TryRemove(session.SessionId, out _);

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

		/// <summary>
		/// Restore in-progress compound partials only for the current cursor word.
		/// Previously every SpokenWords entry was copied into PartialSpokenText, which
		/// re-armed completed words and desynced the cursor on later locks.
		/// </summary>
		private static void SyncPartialSpokenTextFromSession(SessionState session)
		{
			foreach (var word in session.ExpectedWords)
				word.PartialSpokenText = null;

			if (session.Cursor < 0 || session.Cursor >= session.ExpectedWords.Count)
				return;

			var current = session.ExpectedWords[session.Cursor];
			if (!session.SpokenWords.TryGetValue(current.GlobalIndex, out var prevSpoken))
				return;

			if (WordComparisonEngine.IsIncompleteCompoundPartial(current, prevSpoken))
				current.PartialSpokenText = prevSpoken;
		}
	}
}
