using Hafizun.Common.Models;
using MediatR;

namespace Hafizun.Features.LiveRecitation.StartLiveSession
{
	public class StartLiveSessionCommand : IRequest<RequestResult<StartLiveSessionResponse>>
	{
		public Guid TaskId { get; set; }

		/// <summary>
		/// "NewMemorization" | "NearReview" | "FarReview"
		/// </summary>
		public string TaskType { get; set; } = string.Empty;
	}
}
