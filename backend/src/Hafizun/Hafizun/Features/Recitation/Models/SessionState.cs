using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.Recitation.Asr;

namespace Hafizun.Features.FreeRecitation.Models
{
	public class SessionState
	{
		public string SessionId { get; set; }
		public int Cursor { get; set; }
		public List<SessionWord> ExpectedWords { get; set; } = [];
		public Dictionary<int, WordStatus> WordStatuses { get; set; } = [];
		public string LastTranscript { get; set; }
		public string? AsrSessionId { get; set; }
		public IPythonAsrClient? AsrClient { get; set; }
	}
}
