using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;

namespace Hafizun.Features.Profile.SetCurrentPlan
{
    public class SetCurrentPlanEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapPut(ApiRoutes.Profile.currentPlan, async (
                SetCurrentPlanCommand command,
                SetCurrentPlanHandler handler,
                FluentValidation.IValidator<SetCurrentPlanCommand> validator) =>
            {
                var validationResult = await validator.ValidateAsync(command);
                if (!validationResult.IsValid)
                {
                    var errors = string.Join(" ", validationResult.Errors.Select(e => e.ErrorMessage));
                    return Results.BadRequest(EndpointResponse<string>.Failure(
                        "", errors, ErrorCode.BadRequest));
                }

                RequestResult<SetCurrentPlanResponse> res = await handler.Handle(command);
                if (!res.IsSuccess)
                {
                    if (res.ErrorCode == ErrorCode.Unauthorized)
                    {
                        return Results.Json(
                            EndpointResponse<SetCurrentPlanResponse>.Failure(
                                res.Data, res.message, res.ErrorCode),
                            statusCode: StatusCodes.Status401Unauthorized);
                    }

                    if (res.ErrorCode == ErrorCode.NotFound)
                    {
                        return Results.NotFound(
                            EndpointResponse<SetCurrentPlanResponse>.Failure(
                                res.Data, res.message, res.ErrorCode));
                    }

                    return Results.BadRequest(
                        EndpointResponse<SetCurrentPlanResponse>.Failure(
                            res.Data, res.message, res.ErrorCode));
                }

                return Results.Ok(
                    EndpointResponse<SetCurrentPlanResponse>.Success(
                        res.Data, res.message));
            }).RequireAuthorization()
            .WithTags("Profile");
        }
    }
}
