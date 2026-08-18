using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.Recitation.Asr;

namespace Hafizun.Features.FreeRecitation.Models
{
	public class SessionState
	{
		public string SessionId { get; set; } = string.Empty;
		public string UserId { get; set; } = string.Empty;
		public int Cursor { get; set; }
		public List<SessionWord> ExpectedWords { get; set; } = [];
		public Dictionary<int, WordStatus> WordStatuses { get; set; } = [];
		public Dictionary<int, string> SpokenWords { get; set; } = [];
		public string LastTranscript { get; set; } = string.Empty;
		/// <summary>Monotonic locked ASR prefix for the current utterance.</summary>
		public string LockedTranscript { get; set; } = string.Empty;
		/// <summary>
		/// Mushaf cursor at the first lock of this take. Gap-repair realigns from here
		/// (not inferred from the live cursor). Null between takes.
		/// </summary>
		public int? TakeStartCursor { get; set; }
		/// <summary>How many spoken words were already scored via word_stable in the current utterance.</summary>
		public int SpokenWordsEvaluatedInUtterance { get; set; }
		/// <summary>Last ASR <c>word_index</c> scored in this utterance (-1 = none yet).</summary>
		public int LastAsrWordIndexInUtterance { get; set; } = -1;

		/// <summary>Monotonic sequence assigned to each emitted WordEvaluation in this session.</summary>
		public int EvaluationSequence { get; set; }

		public string? AsrSessionId { get; set; }
		public IPythonAsrClient? AsrClient { get; set; }
		public Func<AsrServerEvent, CancellationToken, Task>? AsrMessageHandler { get; set; }

		// ── Live recitation metadata (null for free recitation sessions) ──
		public Guid? LiveTaskId { get; set; }
		public string? LiveTaskType { get; set; }
		public DateTime StartedAtUtc { get; set; } = DateTime.UtcNow;
	}
}
