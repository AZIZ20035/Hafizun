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
					case "partial":
					{
						if (current is not null)
						{
							if (!string.IsNullOrEmpty(evt.EffectiveStableText))
								current.LockedTranscript = evt.EffectiveStableText;
							if (!string.IsNullOrEmpty(evt.Text))
								current.LastTranscript = evt.Text;
						}

						var partialPayload = new PartialTranscriptPayload
						{
							Text = evt.Text ?? string.Empty,
							Stable = evt.Stable ?? evt.EffectiveStableText,
							Hypothesis = evt.Hypothesis ?? evt.Text ?? string.Empty,
							Words = evt.Words
						};

						logger.LogInformation(
							"Python → ASP partial: session={SessionId}, stable='{Stable}', text='{Text}'",
							sessionId,
							partialPayload.Stable,
							partialPayload.Text);

						// Rich payload for new clients.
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
							Text = locked,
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
						var isWordFinal = evt.IsWordFinal;
						var finalPayload = new FinalTranscriptPayload
						{
							Text = evt.Text ?? string.Empty,
							StableText = evt.EffectiveStableText,
							Reason = evt.Reason ?? string.Empty,
							Incremental = evt.Incremental ?? isWordFinal,
							UtteranceComplete = evt.UtteranceComplete ?? !isWordFinal,
							IsWordFinal = isWordFinal
						};

						logger.LogInformation(
							"Python → ASP final: session={SessionId}, wordFinal={WordFinal}, reason={Reason}, text='{Text}', stable='{Stable}'",
							sessionId,
							isWordFinal,
							finalPayload.Reason,
							finalPayload.Text,
							finalPayload.StableText);

						await hubContext.Clients.Group(sessionId)
							.SendAsync("FinalTranscript", finalPayload, ct);

						if (current is null)
							break;

						if (isWordFinal)
						{
							// Mid-ayah locked word(s) — compare new word only.
							var toEvaluate = !string.IsNullOrWhiteSpace(evt.Text)
								? evt.Text!
								: evt.NewText ?? string.Empty;

							if (!string.IsNullOrEmpty(finalPayload.StableText))
								current.LockedTranscript = finalPayload.StableText;
							current.LastTranscript = finalPayload.StableText;

							var spokenCount = TokenizeTranscript(toEvaluate).Count;
							await EvaluateFinalTranscriptAsync(current, toEvaluate, ct);
							current.SpokenWordsEvaluatedInUtterance += spokenCount;
							await sessionStore.UpdateAsync(current);
						}
						else
						{
							// Finished utterance — only score words NOT already scored via word_stable.
							var utteranceText = !string.IsNullOrWhiteSpace(finalPayload.StableText)
								? finalPayload.StableText
								: finalPayload.Text;

							current.LastTranscript = utteranceText;
							current.LockedTranscript = utteranceText;

							var allWords = TokenizeTranscript(utteranceText);
							var already = Math.Clamp(current.SpokenWordsEvaluatedInUtterance, 0, allWords.Count);
							var remainingWords = allWords.Skip(already).ToList();

							logger.LogInformation(
								"[Eval] utterance_complete: session={SessionId} totalSpoken={Total}, alreadyEvaluated={Already}, remaining={Remaining}",
								sessionId,
								allWords.Count,
								already,
								remainingWords.Count);

							if (remainingWords.Count > 0)
							{
								await EvaluateFinalTranscriptAsync(
									current,
									string.Join(' ', remainingWords),
									ct);
							}

							current.LockedTranscript = string.Empty;
							current.SpokenWordsEvaluatedInUtterance = 0;
							await sessionStore.UpdateAsync(current);

							await hubContext.Clients.Group(sessionId)
								.SendAsync("UtteranceComplete", finalPayload, ct);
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

		private async Task EvaluateFinalTranscriptAsync(
			SessionState session,
			string transcript,
			CancellationToken cancellationToken)
		{
			logger.LogInformation(
				"[Eval] session={SessionId} rawFinal='{Transcript}' cursorBefore={Cursor} expectedTotal={ExpectedTotal}",
				session.SessionId,
				transcript,
				session.Cursor,
				session.ExpectedWords.Count);

			// Python returns a full sentence — split into words before comparing.
			var spokenWords = TokenizeTranscript(transcript);

			logger.LogInformation(
				"[Eval] session={SessionId} tokenized {Count} word(s): [{Words}]",
				session.SessionId,
				spokenWords.Count,
				string.Join(" | ", spokenWords));

			if (spokenWords.Count == 0)
			{
				logger.LogWarning(
					"[Eval] session={SessionId} tokenization produced 0 words — skipping comparison.",
					session.SessionId);
				return;
			}

			var result = comparisonEngine.Compare(
				session.ExpectedWords,
				session.Cursor,
				spokenWords);

			if (result.Evaluations.Count == 0)
			{
				logger.LogWarning(
					"[Eval] session={SessionId} engine returned 0 evaluations (cursor={Cursor}).",
					session.SessionId,
					session.Cursor);
				return;
			}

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
			await sessionStore.UpdateAsync(session);

			logger.LogInformation(
				"[Eval] session={SessionId} DONE cursor {Before} → {After}, evaluations={Count}. Emitting WordEvaluationResult to SignalR group.",
				session.SessionId,
				cursorBefore,
				session.Cursor,
				result.Evaluations.Count);

			await hubContext.Clients.Group(session.SessionId)
				.SendAsync("WordEvaluationResult", result.Evaluations, cancellationToken);
		}

		/// <summary>
		/// Splits a full ASR sentence into words. Python does not need to send word-by-word.
		/// </summary>
		private static List<string> TokenizeTranscript(string transcript)
		{
			if (string.IsNullOrWhiteSpace(transcript))
				return [];

			// Split on whitespace, then strip common punctuation that ASR may attach.
			var separators = new[]
			{
				' ', '\t', '\r', '\n',
				'\u00A0', // non-breaking space
				'\u060C', // Arabic comma ،
				'\u061B', // Arabic semicolon ؛
				'\u061F', // Arabic question mark ؟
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
