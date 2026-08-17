using Hafizun.Common.Models;
using MediatR;

namespace Hafizun.Features.LiveRecitation.EndLiveSession
{
	public class EndLiveSessionCommand : IRequest<RequestResult<EndLiveSessionResponse>>
	{
		public string SessionId { get; set; } = string.Empty;
		public bool IsAborted { get; set; } = false;
		public double? DurationSeconds { get; set; }
	}
}
