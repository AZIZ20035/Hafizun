using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using MediatR;
using Microsoft.AspNetCore.Mvc;

namespace Hafizun.Features.Recitation.EndSession
{
	public class EndSessionEndpoint : IEndpoint
	{
		public void MapEndpoint(IEndpointRouteBuilder app)
		{
			app.MapDelete(ApiRoutes.Recitation.EndSession, async (
				string sessionId,
				[FromQuery] bool aborted,
				[FromQuery] double? durationSeconds,
				EndSessionOrchestrator orchestrator,
				FluentValidation.IValidator<EndSessionCommand> validator) =>
			{
				var command = new EndSessionCommand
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
						EndpointResponse<EndSessionResponse>.Failure(
							default,
							errors,
							ErrorCode.BadRequest));
				}

				RequestResult<EndSessionResponse> res = await orchestrator.OrchestrateAsync(command);
				if (!res.IsSuccess)
				{
					if (res.ErrorCode == ErrorCode.Unauthorized)
					{
						return Results.Json(
							EndpointResponse<EndSessionResponse>.Failure(
								res.Data, res.message, res.ErrorCode),
							statusCode: StatusCodes.Status401Unauthorized);
					}
					else if (res.ErrorCode == ErrorCode.Forbidden)
					{
						return Results.Json(
							EndpointResponse<EndSessionResponse>.Failure(
								res.Data, res.message, res.ErrorCode),
							statusCode: StatusCodes.Status403Forbidden);
					}
					else if (res.ErrorCode == ErrorCode.NotFound)
					{
						return Results.NotFound(
							EndpointResponse<EndSessionResponse>.Failure(
								res.Data, res.message, res.ErrorCode));
					}
					else
					{
						return Results.BadRequest(
							EndpointResponse<EndSessionResponse>.Failure(
								res.Data, res.message, res.ErrorCode));
					}
				}

				return Results.Ok(
					EndpointResponse<EndSessionResponse>.Success(
						res.Data, res.message));
			}).RequireAuthorization()
			.WithTags("Recitation");
		}
	}
}

