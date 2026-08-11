using Hafizun.Common.Models;
using MediatR;

namespace Hafizun.Features.PlanManagement.PlanReviewTask.GetMistakesByTaskId
{
	/// <summary>
	/// Query that retrieves per-page error details for a completed live review-task session.
	/// Results are sourced directly from RecitationWordResult, grouped by PageNumber → AyahNumber.
	/// </summary>
	public class GetReviewTaskMistakesQuery
		: IRequest<RequestResult<GetReviewTaskMistakesResponse>>
	{
		/// <summary>ID of the PlanReviewTask whose pages and mistakes are requested.</summary>
		public Guid ReviewTaskId { get; init; }

		/// <summary>Authenticated user ID — used to enforce ownership.</summary>
		public string UserId { get; init; } = string.Empty;
	}
}
