using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Features.PlanManagement.Plan.GetPlanDetails;
using MediatR;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using System.Security.Claims;

namespace Hafizun.Features.PlanManagement.PlanReviewTask.GetByPlanId
{
	/// <summary>
	/// Minimal API endpoint: GET /api/plans/{id}/review-tasks
	/// Requires JWT Bearer authentication.
	/// Returns review tasks only when the requested plan belongs to the current user.
	/// </summary>
	public class GetPlanReviewTasksEndpoint : IEndpoint
	{
		public void MapEndpoint(IEndpointRouteBuilder app)
		{
			app.MapGet(ApiRoutes.Plans.GetReviewTasksById,
				async (
					IMediator mediator,
					ClaimsPrincipal user,
					Guid id,
					int pageNumber = 1,
					int pageSize = 10) =>
				{
					if (pageNumber < 1 || pageSize < 1)
					{
						return Results.BadRequest(
							EndpointResponse<string>.Failure(
								string.Empty,
								"PageNumber and PageSize must be greater than zero.",
								ErrorCode.BadRequest));
					}

					var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
					if (string.IsNullOrWhiteSpace(userId))
					{
						return Results.Unauthorized();
					}

					var plan = await mediator.Send(new GetPlanDetailsQuery
					{
						PlanId = id,
						UserId = userId
					});

					if (plan is null)
					{
						return Results.NotFound(
							EndpointResponse<string>.Failure(
								string.Empty,
								"الخطة غير موجودة.",
								ErrorCode.NotFound));
					}

					var reviewTasks = await mediator.Send(new GetPlanReviewTasksQuery
					{
						PlanId = id,
						UserId = userId,
						PageNumber = pageNumber,
						PageSize = pageSize
					});

					return Results.Ok(
					EndpointResponse<PagedResponse<GetPlanReviewTasksResponse>>.Success(
							reviewTasks, "تم جلب مهام المراجعة بنجاح."));
				})
				.WithTags("Plans")
				.RequireAuthorization(new AuthorizeAttribute
				{
					AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme
				});
		}
	}
}
