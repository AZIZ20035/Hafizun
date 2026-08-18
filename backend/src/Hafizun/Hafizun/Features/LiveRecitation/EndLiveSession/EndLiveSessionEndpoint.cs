using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using MediatR;

namespace Hafizun.Features.LiveRecitation.EndLiveSession
{
	public class EndLiveSessionEndpoint : IEndpoint
	{
		public void MapEndpoint(IEndpointRouteBuilder app)
		{
			app.MapDelete(ApiRoutes.LiveRecitation.EndSession, async (
				string sessionId,
				[Microsoft.AspNetCore.Mvc.FromQuery] bool aborted,
				[Microsoft.AspNetCore.Mvc.FromQuery] double? durationSeconds,
				EndLiveSessionOrchestrator orchestrator,
				FluentValidation.IValidator<EndLiveSessionCommand> validator) =>
			{
				var command = new EndLiveSessionCommand
				{
					SessionId = sessionId,
					IsAborted = aborted,
					DurationSeconds = durationSeconds
				};

				var validationResult = await validator.ValidateAsync(command);
				if (!validationResult.IsValid)
				{
					var errors = string.Join(" ",
						validationResult.Errors.Select(e => e.ErrorMessage));

					return Results.BadRequest(
						EndpointResponse<string>.Failure(
							"",
							errors,
							ErrorCode.BadRequest));
				}

				RequestResult<EndLiveSessionResponse> res = await orchestrator.OrchestrateAsync(command);
				if (!res.IsSuccess)
				{
					if (res.ErrorCode == ErrorCode.Unauthorized)
					{
						return Results.Json(
							EndpointResponse<EndLiveSessionResponse>.Failure(
								res.Data, res.message, res.ErrorCode),
							statusCode: StatusCodes.Status401Unauthorized);
					}
					else if (res.ErrorCode == ErrorCode.Forbidden)
					{
						return Results.Json(
							EndpointResponse<EndLiveSessionResponse>.Failure(
								res.Data, res.message, res.ErrorCode),
							statusCode: StatusCodes.Status403Forbidden);
					}
					else if (res.ErrorCode == ErrorCode.NotFound)
					{
						return Results.NotFound(
							EndpointResponse<EndLiveSessionResponse>.Failure(
								res.Data, res.message, res.ErrorCode));
					}
					else
					{
						return Results.BadRequest(
							EndpointResponse<EndLiveSessionResponse>.Failure(
								res.Data, res.message, res.ErrorCode));
					}
				}

				return Results.Ok(
					EndpointResponse<EndLiveSessionResponse>.Success(
						res.Data, res.message));
			}).RequireAuthorization()
			.WithTags("LiveRecitation");
		}
	}
}
