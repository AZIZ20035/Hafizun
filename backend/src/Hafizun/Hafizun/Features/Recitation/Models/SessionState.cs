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
		public string LastTranscript { get; set; } = string.Empty;
		/// <summary>Monotonic locked ASR prefix for the current utterance.</summary>
		public string LockedTranscript { get; set; } = string.Empty;
		/// <summary>How many spoken words were already scored via word_stable in the current utterance.</summary>
		public int SpokenWordsEvaluatedInUtterance { get; set; }
		public string? AsrSessionId { get; set; }
		public IPythonAsrClient? AsrClient { get; set; }
		public Func<AsrServerEvent, CancellationToken, Task>? AsrMessageHandler { get; set; }
	}
}
