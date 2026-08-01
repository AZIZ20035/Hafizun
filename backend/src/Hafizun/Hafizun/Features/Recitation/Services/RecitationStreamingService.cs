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

				switch (evt.Type)
				{
					case "vad":
					{
						var vadPayload = new VadEventPayload
						{
							Event = evt.VadEvent ?? string.Empty
						};

						logger.LogInformation(
							"Python → ASP vad: session={SessionId}, event={VadEvent}",
							sessionId,
							vadPayload.Event);

						await hubContext.Clients.Group(sessionId)
							.SendAsync("VadEvent", vadPayload, ct);

						// New speech segment — reset live ASR utterance buffers only (keep mushaf cursor).
						if (current is not null &&
						    string.Equals(evt.VadEvent, "speech_start", StringComparison.OrdinalIgnoreCase))
						{
							current.LockedTranscript = string.Empty;
							current.LastTranscript = string.Empty;
							current.SpokenWordsEvaluatedInUtterance = 0;
							current.LastAsrWordIndexInUtterance = -1;
							await sessionStore.UpdateAsync(current);
						}

						break;
					}
					case "partial":
					{
						if (current is not null)
						{
							var stable = evt.Stable ?? string.Empty;
							// Monotonic lock — never shrink mid-utterance.
							if (!string.IsNullOrEmpty(stable) &&
							    stable.Length >= current.LockedTranscript.Length)
								current.LockedTranscript = stable;
							if (!string.IsNullOrEmpty(evt.Text))
								current.LastTranscript = evt.Text;
						}

						var partialPayload = new PartialTranscriptPayload
						{
							Text = evt.Text ?? string.Empty,
							Stable = evt.Stable ?? evt.EffectiveStableText,
							Hypothesis = evt.Hypothesis ?? evt.Text ?? string.Empty,
							Words = evt.Words,
							Held = evt.Held ?? false,
							Streaming = evt.Streaming ?? false
						};

						logger.LogInformation(
							"Python → ASP partial: session={SessionId}, stable='{Stable}', text='{Text}'",
							sessionId,
							partialPayload.Stable,
							partialPayload.Text);

						await hubContext.Clients.Group(sessionId)
							.SendAsync("PartialTranscript", partialPayload, ct);
						break;
					}
					case "stable":
					{
						var locked = evt.Text ?? evt.EffectiveStableText;
						if (current is not null && !string.IsNullOrEmpty(locked))
						{
							// Locked text is monotonic — never shrink during an utterance.
							if (locked.Length >= current.LockedTranscript.Length)
								current.LockedTranscript = locked;
							current.LastTranscript = locked;
							await sessionStore.UpdateAsync(current);
						}

						var stablePayload = new StableTranscriptPayload
						{
							Text = locked ?? string.Empty,
							NewText = evt.NewText ?? string.Empty,
							Incremental = evt.Incremental ?? true,
							Reason = evt.Reason ?? string.Empty
						};

						logger.LogInformation(
							"Python → ASP stable: session={SessionId}, text='{Text}', newText='{NewText}', reason={Reason}",
							sessionId,
							stablePayload.Text,
							stablePayload.NewText,
							stablePayload.Reason);

						await hubContext.Clients.Group(sessionId)
							.SendAsync("StableTranscript", stablePayload, ct);
						break;
					}
					case "final":
					{
						// Prefer utterance-complete over word_stable when both signals appear.
						var isUtteranceDone = evt.IsUtteranceCompleteFinal;
						var isWordFinal = evt.IsWordFinal;

						var finalPayload = new FinalTranscriptPayload
						{
							Text = evt.Text ?? string.Empty,
							StableText = evt.EffectiveStableText,
							Reason = evt.Reason ?? string.Empty,
							Incremental = evt.Incremental ?? isWordFinal,
							UtteranceComplete = isUtteranceDone,
							IsWordFinal = isWordFinal,
							WordIndex = evt.WordIndex,
							Repeat = evt.Repeat ?? false,
							QuranAligned = evt.QuranAligned,
							MatchScore = evt.MatchScore,
							Coverage = evt.Coverage,
							Surah = evt.Surah,
							Ayah = evt.Ayah,
							SurahName = evt.SurahName,
							CanonicalAyah = evt.CanonicalAyah
						};

						logger.LogInformation(
							"Python → ASP final: session={SessionId}, wordFinal={WordFinal}, utteranceDone={UtteranceDone}, reason={Reason}, wordIndex={WordIndex}, text='{Text}', stable='{Stable}'",
							sessionId,
							isWordFinal,
							isUtteranceDone,
							finalPayload.Reason,
							finalPayload.WordIndex,
							finalPayload.Text,
							finalPayload.StableText);

						await hubContext.Clients.Group(sessionId)
							.SendAsync("FinalTranscript", finalPayload, ct);

						if (current is null)
							break;

						if (isWordFinal)
						{
							// Practice repeat of the same locked word — do not advance mushaf cursor.
							if (evt.Repeat == true)
							{
								logger.LogInformation(
									"[Eval] repeat=true word_stable ignored for scoring. session={SessionId} text='{Text}'",
									sessionId,
									evt.Text);
								break;
							}

							// Python sends exactly one locked word in text — score it immediately.
							var spokenWord = (evt.Text ?? evt.NewText ?? string.Empty).Trim();

							var stableText = finalPayload.StableText;
							if (!string.IsNullOrEmpty(stableText) &&
							    stableText.Length >= current.LockedTranscript.Length)
								current.LockedTranscript = stableText;
							current.LastTranscript = current.LockedTranscript;

							await ScoreAndEmitSpokenWordAsync(
								current,
								spokenWord,
								asrWordIndex: evt.WordIndex,
								cancellationToken: ct);
						}
						else if (isUtteranceDone)
						{
							// Segment complete: do NOT re-score full text / stable_text.
							// All scoring already happened on word_stable events.
							if (!string.IsNullOrEmpty(finalPayload.StableText) ||
							    !string.IsNullOrEmpty(finalPayload.Text))
							{
								var doneText = !string.IsNullOrWhiteSpace(finalPayload.StableText)
									? finalPayload.StableText
									: finalPayload.Text;
								current.LastTranscript = doneText;
								current.LockedTranscript = doneText;
							}

							logger.LogInformation(
								"[Eval] utterance_complete: session={SessionId} scoredWordsThisUtterance={Already} — no re-score of full segment.",
								sessionId,
								current.SpokenWordsEvaluatedInUtterance);

							current.LockedTranscript = string.Empty;
							current.SpokenWordsEvaluatedInUtterance = 0;
							current.LastAsrWordIndexInUtterance = -1;
							await sessionStore.UpdateAsync(current);

							await hubContext.Clients.Group(sessionId)
								.SendAsync("UtteranceComplete", finalPayload, ct);

							// Keep socket open; restart segment for next ayah.
							if (current.AsrClient is { IsConnected: true } asr)
							{
								try
								{
									await asr.StartAsync(ct);
									logger.LogInformation(
										"Python ← ASP start (next segment): session={SessionId}",
										sessionId);
								}
								catch (Exception ex)
								{
									logger.LogWarning(
										ex,
										"Failed to send start after utterance_complete: session={SessionId}",
										sessionId);
								}
							}
						}

						break;
					}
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
			};

			session.AsrMessageHandler = handler;
			session.AsrClient.MessageReceived += handler;
		}

		/// <summary>
		/// Score one ASR-locked word against mushaf cursor and push FE update(s) in WordIndex order.
		/// Python word_stable already sends a single word — no ayah splitting.
		/// </summary>
		private async Task ScoreAndEmitSpokenWordAsync(
			SessionState session,
			string spokenWord,
			int? asrWordIndex,
			CancellationToken cancellationToken)
		{
			if (string.IsNullOrWhiteSpace(spokenWord))
				return;

			// Prefer the single locked token. Only split if Python accidentally sent spaces.
			var token = spokenWord.Trim();
			if (token.Contains(' ', StringComparison.Ordinal) ||
			    token.Contains('\u00A0', StringComparison.Ordinal))
			{
				logger.LogWarning(
					"[Eval] word_stable contained spaces; scoring first token only. session={SessionId} raw='{Raw}'",
					session.SessionId,
					token);
				token = TokenizeTranscript(token).FirstOrDefault() ?? string.Empty;
			}

			if (string.IsNullOrWhiteSpace(token))
				return;

			// Enforce ASR utterance order — check before scoring, commit only after success.
			if (asrWordIndex is int idx)
			{
				if (idx < session.LastAsrWordIndexInUtterance)
				{
					logger.LogWarning(
						"[Eval] Out-of-order ASR word_index={WordIndex} (last={Last}) for session={SessionId}; ignoring spoken='{Spoken}'",
						idx,
						session.LastAsrWordIndexInUtterance,
						session.SessionId,
						spokenWord);
					return;
				}

				if (idx == session.LastAsrWordIndexInUtterance)
				{
					logger.LogWarning(
						"[Eval] Duplicate ASR word_index={WordIndex} for session={SessionId}; ignoring spoken='{Spoken}'",
						idx,
						session.SessionId,
						spokenWord);
					return;
				}
			}

			logger.LogInformation(
				"[Eval] Word-by-word: session={SessionId} asrWordIndex={AsrIndex} cursorBefore={Cursor} spoken='{Spoken}'",
				session.SessionId,
				asrWordIndex,
				session.Cursor,
				token);

			var result = comparisonEngine.CompareNextWord(
				session.ExpectedWords,
				session.Cursor,
				token);

			if (result.Evaluations.Count == 0)
			{
				logger.LogWarning(
					"[Eval] session={SessionId} no evaluations for spoken='{Spoken}' (cursor={Cursor}).",
					session.SessionId,
					token,
					session.Cursor);
				return;
			}

			// Commit ASR index only after a real score so empty/past-end does not burn the slot.
			if (asrWordIndex is int committedIdx)
				session.LastAsrWordIndexInUtterance = committedIdx;

			foreach (var evaluation in result.Evaluations)
			{
				session.WordStatuses[evaluation.WordIndex] = evaluation.Status;
				logger.LogInformation(
					"[Eval] Apply status wordIndex={WordIndex} status={Status} expected='{Expected}' spoken='{Spoken}' notes={NoteCount}",
					evaluation.WordIndex,
					evaluation.Status,
					evaluation.ExpectedWord,
					evaluation.SpokenWord,
					evaluation.Notes.Count);
			}

			var cursorBefore = session.Cursor;
			session.Cursor = result.NewCursor;
			session.SpokenWordsEvaluatedInUtterance++;
			await sessionStore.UpdateAsync(session);

			logger.LogInformation(
				"[Eval] session={SessionId} word done cursor {Before} → {After}, evaluations={Count}. Emitting WordEvaluationResult.",
				session.SessionId,
				cursorBefore,
				session.Cursor,
				result.Evaluations.Count);

			// Emit in mushaf order, one evaluation at a time so FE can paint word-by-word.
			foreach (var evaluation in result.Evaluations.OrderBy(e => e.WordIndex))
			{
				await hubContext.Clients.Group(session.SessionId)
					.SendAsync("WordEvaluationResult", new[] { evaluation }, cancellationToken);
			}
		}

		/// <summary>
		/// Rare fallback when a "single word" payload still contains whitespace.
		/// </summary>
		private static List<string> TokenizeTranscript(string transcript)
		{
			if (string.IsNullOrWhiteSpace(transcript))
				return [];

			var separators = new[]
			{
				' ', '\t', '\r', '\n',
				'\u00A0',
				'\u060C',
				'\u061B',
				'\u061F',
				'.', ',', ';', '!', '?', ':', '"', '\'', '(', ')', '[', ']', '{', '}', '«', '»'
			};

			return transcript
				.Split(separators, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
				.Where(w => w.Length > 0)
				.ToList();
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
