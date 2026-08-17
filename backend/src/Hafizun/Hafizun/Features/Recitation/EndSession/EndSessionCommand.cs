using Hafizun.Common.Models;
using MediatR;

namespace Hafizun.Features.Recitation.EndSession
{
	public class EndSessionCommand : IRequest<RequestResult<EndSessionResponse>>
	{
		public string SessionId { get; set; } = string.Empty;
		public bool IsAborted { get; set; }
		public double? DurationSeconds { get; set; }
	}
}
