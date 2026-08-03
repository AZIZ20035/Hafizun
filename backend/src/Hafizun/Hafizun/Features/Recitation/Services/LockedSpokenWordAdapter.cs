using Hafizun.Features.Recitation.Asr;
using Hafizun.Features.Recitation.Models;

namespace Hafizun.Features.Recitation.Services
{
	/// <summary>
	/// Normalizes Python ASR events into <see cref="LockedSpokenWord"/> for the comparison engine.
	/// Contract (v0.2.54): compare LOCKED words only — never partial / provisional text.
	/// </summary>
	public static class LockedSpokenWordAdapter
	{
		/// <summary>
		/// Accept mid-ayah word lock for comparison.
		/// Returns false for segment-complete, duplicates, or inconsistent payloads.
		/// </summary>
		public static bool TryAccept(
			AsrServerEvent ev,
			int lastAcceptedWordIndex,
			string previousLockedLine,
			out LockedSpokenWord? spoken)
		{
			spoken = null;

			if (!string.Equals(ev.Type, "final", StringComparison.OrdinalIgnoreCase))
				return false;

			// Segment end is not a mid-ayah lock.
			if (ev.IsUtteranceCompleteFinal || ev.UtteranceComplete == true)
				return false;

			var reasonOk = string.Equals(ev.Reason, "word_stable", StringComparison.OrdinalIgnoreCase)
			               || ev.Incremental == true;
			if (!reasonOk)
				return false;

			// Practice repeat — do not advance mushaf cursor.
			if (ev.Repeat == true)
				return false;

			if (ev.WordIndex is not int idx)
				return false;

			if (idx <= lastAcceptedWordIndex)
				return false;

			var rawText = (ev.Text ?? string.Empty).Trim();
			if (rawText.Length == 0)
				return false;

			// v0.2.54 locks +1 word; if text ever has spaces, take the first token
			// instead of dropping the lock (drops caused cursor desync / false Missing).
			var word = FirstToken(rawText);
			if (word.Length == 0)
				return false;

			var line = ResolveStableLine(ev, previousLockedLine, word, idx);
			if (line.Length == 0)
				return false;

			var lineWords = CountWords(line);
			if (lineWords < idx + 1)
				return false;

			// Never shrink locked line (stale decode) — except after a segment buffer reset.
			var prevWords = CountWords(previousLockedLine);
			if (prevWords > 0 && lineWords < prevWords)
				return false;

			spoken = new LockedSpokenWord
			{
				WordIndex = idx,
				Word = word,
				StableText = line,
				FromPhraseChunk = ev.Chunk == true,
				LatencyMs = ev.AsrMs ?? ev.LatencyMs
			};
			return true;
		}

		/// <summary>
		/// Prefer <c>stable_text</c> / <c>stable</c>; if missing, synthesize from previous + word
		/// so a lock is not dropped while the FE caption still shows the word.
		/// </summary>
		private static string ResolveStableLine(
			AsrServerEvent ev,
			string previousLockedLine,
			string word,
			int idx)
		{
			if (!string.IsNullOrWhiteSpace(ev.StableText))
				return ev.StableText.Trim();

			if (!string.IsNullOrWhiteSpace(ev.Stable))
				return ev.Stable.Trim();

			var prev = (previousLockedLine ?? string.Empty).Trim();
			if (prev.Length == 0)
				return idx == 0 ? word : string.Empty;

			// Append only when this lock is the next sequential ASR index.
			if (CountWords(prev) == idx)
				return prev + " " + word;

			return string.Empty;
		}

		private static string FirstToken(string text)
		{
			var parts = text.Split([' ', '\u00A0', '\t', '\r', '\n'], StringSplitOptions.RemoveEmptyEntries);
			return parts.Length == 0 ? string.Empty : parts[0].Trim();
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
