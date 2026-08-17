using System.Collections.Concurrent;
using System.Threading;
using Hafizun.Common.Options;
using Hafizun.Features.FreeRecitation.Enums;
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

						// VAD is UI-only — including context_scroll / scroll.
						// Do NOT stop scoring, reset mushaf cursor, or clear locked caption.
						// Word_stable events must keep being accepted after scroll.
						if (string.Equals(evt.VadEvent, "speech_start", StringComparison.OrdinalIgnoreCase))
							logger.LogInformation("Voice start: session={SessionId}", sessionId);
						else if (string.Equals(evt.VadEvent, "speech_end", StringComparison.OrdinalIgnoreCase))
							logger.LogInformation("Voice end: session={SessionId}", sessionId);
						else if (string.Equals(evt.VadEvent, "scroll", StringComparison.OrdinalIgnoreCase)
						         || string.Equals(evt.Reason, "context_scroll", StringComparison.OrdinalIgnoreCase))
							logger.LogDebug(
								"ASR context scroll (continue scoring): session={SessionId}",
								sessionId);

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
						// Locked prefix UI + catch-up when growth arrives without a new word_stable.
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

						if (current is not null
						    && LockedSpokenWordAdapter.TryAcceptLockedGrowth(
							    locked,
							    current.LastAsrWordIndexInUtterance,
							    current.LockedTranscript,
							    evt.AsrMs ?? evt.LatencyMs,
							    out var stableSpoken)
						    && stableSpoken is not null)
						{
							logger.LogInformation(
								"ASR stable catch-up: session={SessionId}, newWords={NewWords}, lockedWords={LockedWords}",
								sessionId,
								stableSpoken.Words.Count,
								LockedSpokenWordAdapter.CountWords(stableSpoken.StableText));
							await OnLockedWordAsync(current, stableSpoken, ct);
						}

						break;
					}
					case "final":
					{
						var isUtteranceDone = evt.IsUtteranceCompleteFinal;
						var isWordFinal = evt.IsWordFinal;

						if (string.Equals(evt.Reason, "word_stable", StringComparison.OrdinalIgnoreCase)
						    && !isWordFinal
						    && !isUtteranceDone)
						{
							logger.LogInformation(
								"ASR word_stable not scored: session={SessionId}, incremental={Incremental}, utteranceComplete={UtteranceComplete}, reason={Reason}",
								sessionId,
								evt.Incremental,
								evt.UtteranceComplete,
								evt.Reason);
						}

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
								Incremental = evt.Incremental ?? true,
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
								    out var spoken,
								    out var rejectReason) ||
							    spoken is null)
							{
								logger.LogInformation(
									"ASR word_stable rejected: session={SessionId}, reject={Reject}, prevWords={PrevWords}, stableWords={StableWords}, wordIndex={WordIndex}",
									sessionId,
									rejectReason ?? "unknown",
									LockedSpokenWordAdapter.CountWords(current.LockedTranscript),
									LockedSpokenWordAdapter.CountWords(evt.EffectiveStableText),
									evt.WordIndex);
							}
							else
							{
								await OnLockedWordAsync(current, spoken, ct);
							}

							await TryCatchUpLockedGrowthAsync(
								current, evt.EffectiveStableText, evt.AsrMs ?? evt.LatencyMs, ct);
						}
						else if (isUtteranceDone)
						{
							if (LockedSpokenWordAdapter.TryAcceptTail(
								    evt,
								    current.LastAsrWordIndexInUtterance,
								    current.LockedTranscript,
								    out var tailSpoken) && tailSpoken is not null)
							{
								logger.LogInformation(
									"ASR stop tail catch-up: session={SessionId}, newWords={NewWords}",
									sessionId,
									tailSpoken.Words.Count);
								await OnLockedWordAsync(current, tailSpoken, ct);
							}

							await OnUtteranceCompleteAsync(current, finalPayload, ct);
						}
						else
						{
							await TryCatchUpLockedGrowthAsync(
								current, evt.EffectiveStableText, evt.AsrMs ?? evt.LatencyMs, ct);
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
							current.TakeStartCursor = null;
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
		/// Mid-take: score from locked <see cref="LockedSpokenWord.StableText"/> (source of truth).
		/// May advance multiple mushaf words when gap-repair / catch-up grows the locked line.
		/// </summary>
		private async Task OnLockedWordAsync(
			SessionState session,
			LockedSpokenWord spoken,
			CancellationToken cancellationToken)
		{
			// Commit ASR lock first (monotonic) so duplicates cannot re-enter.
			session.LastAsrWordIndexInUtterance = Math.Max(
				session.LastAsrWordIndexInUtterance,
				spoken.WordIndex);

			var previousLockedLine = session.LockedTranscript;
			if (string.IsNullOrWhiteSpace(previousLockedLine))
				session.TakeStartCursor = session.Cursor;

			session.LockedTranscript = spoken.StableText;

			var result = comparisonEngine.OnLockedWord(
				session.ExpectedWords,
				session.Cursor,
				spoken,
				session.WordStatuses,
				previousLockedLine,
				session.TakeStartCursor);

			if (result.Evaluations.Count == 0)
			{
				await sessionStore.UpdateAsync(session);
				return;
			}

			logger.LogInformation(
				"Locked word scored: session={SessionId} takeStart={TakeStart} cursorIn={CursorIn} cursorOut={CursorOut} evals={EvalCount}",
				session.SessionId,
				session.TakeStartCursor,
				session.Cursor,
				result.NewCursor,
				result.Evaluations.Count);

			// Diagnostic: every Missing is logged with expected forms + the locked line so a live
			// session tells us whether a false-Missing came from the aligner (word present in
			// stable_text but scored Missing) or from ASR (word never locked). Do not remove.
			foreach (var miss in result.Evaluations)
			{
				if (miss.Status != WordStatus.Missing)
					continue;

				var expected = miss.WordIndex >= 0 && miss.WordIndex < session.ExpectedWords.Count
					? session.ExpectedWords[miss.WordIndex]
					: null;

				logger.LogInformation(
					"Missing word: session={SessionId} index={Index} uthmani={Uthmani} imlaei={Imlaei} norm={Norm} cursorIn={CursorIn} cursorOut={CursorOut} stable={Stable}",
					session.SessionId,
					miss.WordIndex,
					expected?.Text,
					expected?.ImlaeiText,
					expected?.NormalizedText,
					session.Cursor,
					result.NewCursor,
					spoken.StableText);
			}

			foreach (var evaluation in result.Evaluations)
			{
				evaluation.Sequence = ++session.EvaluationSequence;

				// Extra is spoken-only (insert / re-say / beyond end). Do not overwrite
				// a mushaf word's Correct/Wrong/Missing in the session map — FE still
				// receives Extra on WordEvaluationResult.
				if (evaluation.Status == WordStatus.Extra)
					continue;

				session.WordStatuses[evaluation.WordIndex] = evaluation.Status;
				session.SpokenWords[evaluation.WordIndex] = evaluation.SpokenWord;
			}

			session.Cursor = result.NewCursor;
			session.SpokenWordsEvaluatedInUtterance += Math.Max(1, spoken.Words.Count);

			await hubContext.Clients.Group(session.SessionId)
				.SendAsync("WordEvaluationResult", result.Evaluations, cancellationToken);

			await sessionStore.UpdateAsync(session);
		}

		/// Catch-up when <c>final</c> carries a longer locked prefix than we have scored
		/// (gap-repair without a new word_stable, or word_stable with extra stable growth).
		/// </summary>
		private async Task TryCatchUpLockedGrowthAsync(
			SessionState session,
			string? grownLine,
			double? latencyMs,
			CancellationToken cancellationToken)
		{
			if (string.IsNullOrWhiteSpace(grownLine))
				return;
			if (LockedSpokenWordAdapter.CountWords(grownLine)
			    <= LockedSpokenWordAdapter.CountWords(session.LockedTranscript))
				return;

			if (!LockedSpokenWordAdapter.TryAcceptLockedGrowth(
				    grownLine,
				    session.LastAsrWordIndexInUtterance,
				    session.LockedTranscript,
				    latencyMs,
				    out var grown)
			    || grown is null)
				return;

			logger.LogInformation(
				"ASR final stable catch-up: session={SessionId}, newWords={NewWords}, lockedWords={LockedWords}",
				session.SessionId,
				grown.Words.Count,
				LockedSpokenWordAdapter.CountWords(grown.StableText));
			await OnLockedWordAsync(session, grown, cancellationToken);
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
			session.TakeStartCursor = null;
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
	}
}
