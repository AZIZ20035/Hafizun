using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using MediatR;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using System.Security.Claims;

namespace Hafizun.Features.PlanManagement.PlanReviewTask.GetMistakesByTaskId
{
	/// <summary>
	/// GET /api/plans/review-tasks/{taskId}/mistakes
	/// Returns page-grouped mistake details for a completed live review-task session.
	/// Requires JWT Bearer authentication.
	/// </summary>
	public class GetReviewTaskMistakesEndpoint : IEndpoint
	{
		public void MapEndpoint(IEndpointRouteBuilder app)
		{
			app.MapGet(
				ApiRoutes.Plans.GetReviewTaskMistakes,
				async (
					Guid taskId,
					IMediator mediator,
					ClaimsPrincipal user) =>
				{
					var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
					if (string.IsNullOrWhiteSpace(userId))
					{
						return Results.Unauthorized();
					}

					var query = new GetReviewTaskMistakesQuery
					{
						ReviewTaskId = taskId,
						UserId       = userId
					};

					var result = await mediator.Send(query);

					if (!result.IsSuccess)
					{
						return result.ErrorCode switch
						{
							ErrorCode.NotFound => Results.NotFound(
								EndpointResponse<GetReviewTaskMistakesResponse>.Failure(
									result.Data, result.message, result.ErrorCode)),
							ErrorCode.BadRequest => Results.BadRequest(
								EndpointResponse<GetReviewTaskMistakesResponse>.Failure(
									result.Data, result.message, result.ErrorCode)),
							_ => Results.Json(
								EndpointResponse<GetReviewTaskMistakesResponse>.Failure(
									result.Data, result.message, result.ErrorCode),
								statusCode: StatusCodes.Status500InternalServerError)
						};
					}

					return Results.Ok(
						EndpointResponse<GetReviewTaskMistakesResponse>.Success(
							result.Data, result.message));
				})
				.WithTags("Plans")
				.RequireAuthorization(new AuthorizeAttribute
				{
					AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme
				});
		}
	}
}
