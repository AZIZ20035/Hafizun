using Hafizun.Features.Recitation.Asr;
using Hafizun.Features.Recitation.Models;

namespace Hafizun.Features.Recitation.Services
{
	/// <summary>
	/// Normalizes Python ASR events into <see cref="LockedSpokenWord"/> for the comparison engine.
	/// Contract: score LOCKED words only — never partial / provisional text.
	/// Prefer <c>stable_text</c> as the monotonic source of truth (supports gap-repair catch-up).
	/// </summary>
	public static class LockedSpokenWordAdapter
	{
		/// <summary>
		/// Accept mid-take word lock(s) for comparison.
		/// Returns false for segment-complete, duplicates, shrinks, or non-scoring payloads.
		/// </summary>
		public static bool TryAccept(
			AsrServerEvent ev,
			int lastAcceptedWordIndex,
			string previousLockedLine,
			out LockedSpokenWord? spoken) =>
			TryAccept(ev, lastAcceptedWordIndex, previousLockedLine, out spoken, out _);

		/// <summary>
		/// Same as <see cref="TryAccept(AsrServerEvent,int,string,out LockedSpokenWord?)"/> with a reject reason for logs.
		/// </summary>
		public static bool TryAccept(
			AsrServerEvent ev,
			int lastAcceptedWordIndex,
			string previousLockedLine,
			out LockedSpokenWord? spoken,
			out string? rejectReason)
		{
			spoken = null;
			rejectReason = null;

			if (!string.Equals(ev.Type, "final", StringComparison.OrdinalIgnoreCase))
			{
				rejectReason = "not_final";
				return false;
			}

			// Segment end is not a mid-take lock.
			if (ev.IsUtteranceCompleteFinal || ev.UtteranceComplete == true)
			{
				rejectReason = "utterance_complete";
				return false;
			}

			// Practice repeat — do not advance mushaf cursor.
			if (ev.Repeat == true)
			{
				rejectReason = "repeat";
				return false;
			}

			// Primary scoring channel only.
			if (!string.Equals(ev.Reason, "word_stable", StringComparison.OrdinalIgnoreCase))
			{
				rejectReason = "reason_not_word_stable";
				return false;
			}

			// Mid-stream lock: missing incremental counts as true; explicit false rejects.
			if (ev.Incremental == false)
			{
				rejectReason = "incremental_false";
				return false;
			}

			var prev = (previousLockedLine ?? string.Empty).Trim();
			var prevCount = CountWords(prev);

			var line = ResolveStableLine(ev, prev);
			if (line.Length == 0)
			{
				rejectReason = "empty_line";
				return false;
			}

			return TryBuildGrowth(
				line,
				prev,
				prevCount,
				lastAcceptedWordIndex,
				ev.WordIndex,
				ev.Chunk == true,
				ev.AsrMs ?? ev.LatencyMs,
				out spoken,
				out rejectReason);
		}

		/// <summary>
		/// Prefer <c>stable_text</c> / <c>stable</c>; if missing, synthesize from previous + text
		/// so a lock is not dropped while the FE caption still shows the word.
		/// </summary>
		private static string ResolveStableLine(AsrServerEvent ev, string previousLockedLine)
		{
			if (!string.IsNullOrWhiteSpace(ev.StableText))
				return ev.StableText.Trim();

			if (!string.IsNullOrWhiteSpace(ev.Stable))
				return ev.Stable.Trim();

			var word = (ev.Text ?? string.Empty).Trim();
			if (word.Length == 0)
				return string.Empty;

			// First token only when synthesizing — multi-token text is unreliable without stable_text.
			var first = Tokenize(word);
			if (first.Count == 0)
				return string.Empty;

			var token = first[0];
			var prev = (previousLockedLine ?? string.Empty).Trim();
			return prev.Length == 0 ? token : prev + " " + token;
		}

		/// <summary>
		/// Optional catch-up on manual_stop / utterance_complete from <c>stable_text</c> growth.
		/// </summary>
		public static bool TryAcceptTail(
			AsrServerEvent ev,
			int lastAcceptedWordIndex,
			string previousLockedLine,
			out LockedSpokenWord? spoken)
		{
			var line = !string.IsNullOrWhiteSpace(ev.StableText)
				? ev.StableText.Trim()
				: !string.IsNullOrWhiteSpace(ev.Stable)
					? ev.Stable.Trim()
					: (ev.Text ?? string.Empty).Trim();

			return TryAcceptLockedGrowth(
				line,
				lastAcceptedWordIndex,
				previousLockedLine,
				ev.AsrMs ?? ev.LatencyMs,
				out spoken);
		}

		/// <summary>
		/// Catch-up when a locked prefix grew (e.g. <c>type=stable</c> phrase chunk / gap-repair)
		/// without a new <c>word_stable</c> final.
		/// </summary>
		public static bool TryAcceptLockedGrowth(
			string? lockedLine,
			int lastAcceptedWordIndex,
			string previousLockedLine,
			out LockedSpokenWord? spoken) =>
			TryAcceptLockedGrowth(lockedLine, lastAcceptedWordIndex, previousLockedLine, latencyMs: null, out spoken);

		public static bool TryAcceptLockedGrowth(
			string? lockedLine,
			int lastAcceptedWordIndex,
			string previousLockedLine,
			double? latencyMs,
			out LockedSpokenWord? spoken)
		{
			spoken = null;
			var line = (lockedLine ?? string.Empty).Trim();
			if (line.Length == 0)
				return false;

			var prev = (previousLockedLine ?? string.Empty).Trim();
			var prevCount = CountWords(prev);
			return TryBuildGrowth(
				line,
				prev,
				prevCount,
				lastAcceptedWordIndex,
				wordIndexHint: null,
				fromPhraseChunk: true,
				latencyMs,
				out spoken,
				out _);
		}

		private static bool TryBuildGrowth(
			string line,
			string prev,
			int prevCount,
			int lastAcceptedWordIndex,
			int? wordIndexHint,
			bool fromPhraseChunk,
			double? latencyMs,
			out LockedSpokenWord? spoken,
			out string? rejectReason)
		{
			spoken = null;
			rejectReason = null;

			var lineWords = Tokenize(line);
			if (lineWords.Count == 0)
			{
				rejectReason = "empty_tokens";
				return false;
			}

			// Never shrink locked caption mid-take (stale decode / scroll race).
			if (prevCount > 0 && lineWords.Count < prevCount)
			{
				rejectReason = "shrink";
				return false;
			}

			// No growth and identical line → duplicate / no-op.
			if (lineWords.Count == prevCount
			    && string.Equals(line, prev, StringComparison.Ordinal))
			{
				rejectReason = "duplicate";
				return false;
			}

			// Same length but different text (rare rewrite) — still accept so cumulative
			// aligner can re-score; gap-repair may also append one or more words.
			var newWords = lineWords.Count > prevCount
				? lineWords.Skip(prevCount).ToList()
				: lineWords.ToList();

			if (newWords.Count == 0)
			{
				rejectReason = "no_new_words";
				return false;
			}

			// Prefer ASR word_index when monotonic; otherwise derive from stable_text length.
			var derivedIndex = lineWords.Count - 1;
			var idx = wordIndexHint is int wi && wi > lastAcceptedWordIndex
				? wi
				: Math.Max(derivedIndex, lastAcceptedWordIndex + 1);

			spoken = new LockedSpokenWord
			{
				WordIndex = idx,
				Words = newWords,
				StableText = line,
				FromPhraseChunk = fromPhraseChunk || newWords.Count > 1,
				LatencyMs = latencyMs
			};
			return true;
		}

		private static IReadOnlyList<string> Tokenize(string text)
		{
			var parts = text.Split([' ', '\u00A0', '\t', '\r', '\n'], StringSplitOptions.RemoveEmptyEntries);
			return parts.Select(p => p.Trim()).Where(p => p.Length > 0).ToList();
		}

		public static int CountWords(string? text)
		{
			if (string.IsNullOrWhiteSpace(text))
				return 0;

			return text
				.Split([' ', '\u00A0', '\t', '\r', '\n'], StringSplitOptions.RemoveEmptyEntries)
				.Length;
		}
	}
}
