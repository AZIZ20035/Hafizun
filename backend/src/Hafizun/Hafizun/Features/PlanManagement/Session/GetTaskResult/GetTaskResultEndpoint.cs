using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using MediatR;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Routing;
using System;
using System.Security.Claims;

namespace Hafizun.Features.PlanManagement.Session.GetTaskResult
{
	public class GetTaskResultEndpoint : IEndpoint
	{
		public void MapEndpoint(IEndpointRouteBuilder app)
		{
			// Map on ApiRoutes.Plans.GetTaskResult ("/api/plans/tasks/{taskId:guid}/result")
			app.MapGet(
				ApiRoutes.Plans.GetTaskResult,
				async (
					Guid taskId,
					[FromQuery] string? taskType,
					IMediator mediator,
					ClaimsPrincipal user) =>
				{
					var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
					if (string.IsNullOrWhiteSpace(userId))
					{
						return Results.Unauthorized();
					}

					var query = new GetTaskResultQuery
					{
						TaskId = taskId,
						TaskType = taskType,
						UserId = userId
					};

					var result = await mediator.Send(query);

					if (!result.IsSuccess)
					{
						return result.ErrorCode switch
						{
							ErrorCode.NotFound => Results.NotFound(
								EndpointResponse<GetTaskResultResponse>.Failure(
									result.Data, result.message, result.ErrorCode)),
							ErrorCode.Unauthorized => Results.Json(
								EndpointResponse<GetTaskResultResponse>.Failure(
									result.Data, result.message, result.ErrorCode),
								statusCode: StatusCodes.Status401Unauthorized),
							ErrorCode.BadRequest => Results.BadRequest(
								EndpointResponse<GetTaskResultResponse>.Failure(
									result.Data, result.message, result.ErrorCode)),
							_ => Results.Json(
								EndpointResponse<GetTaskResultResponse>.Failure(
									result.Data, result.message, result.ErrorCode),
								statusCode: StatusCodes.Status500InternalServerError)
						};
					}

					return Results.Ok(
						EndpointResponse<GetTaskResultResponse>.Success(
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
