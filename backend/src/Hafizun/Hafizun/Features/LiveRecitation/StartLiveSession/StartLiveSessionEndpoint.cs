using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using MediatR;

namespace Hafizun.Features.LiveRecitation.StartLiveSession
{
	public class StartLiveSessionEndpoint : IEndpoint
	{
		public void MapEndpoint(IEndpointRouteBuilder app)
		{
			app.MapPost(ApiRoutes.LiveRecitation.StartSession, async (
				StartLiveSessionCommand command,
				IMediator mediator,
				FluentValidation.IValidator<StartLiveSessionCommand> validator) =>
			{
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

				RequestResult<StartLiveSessionResponse> res = await mediator.Send(command);
				if (!res.IsSuccess)
				{
					if (res.ErrorCode == ErrorCode.Unauthorized)
					{
						return Results.Json(
							EndpointResponse<StartLiveSessionResponse>.Failure(
								res.Data, res.message, res.ErrorCode),
							statusCode: StatusCodes.Status401Unauthorized);
					}
					else if (res.ErrorCode == ErrorCode.NotFound)
					{
						return Results.NotFound(
							EndpointResponse<StartLiveSessionResponse>.Failure(
								res.Data, res.message, res.ErrorCode));
					}
					else
					{
						return Results.BadRequest(
							EndpointResponse<StartLiveSessionResponse>.Failure(
								res.Data, res.message, res.ErrorCode));
					}
				}

				return Results.Ok(
					EndpointResponse<StartLiveSessionResponse>.Success(
						res.Data, res.message));
			}).RequireAuthorization()
			.WithTags("LiveRecitation");
		}
	}
}
