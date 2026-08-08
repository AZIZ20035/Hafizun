using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;

namespace Hafizun.Features.Profile.CompleteOnboarding
{
    public class CompleteOnboardingEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapPatch(ApiRoutes.Profile.onboarding, async (
                CompleteOnboardingCommand command,
                CompleteOnboardingHandler handler,
                FluentValidation.IValidator<CompleteOnboardingCommand> validator) =>
            {
                var validationResult = await validator.ValidateAsync(command);
                if (!validationResult.IsValid)
                {
                    var errors = string.Join(" ", validationResult.Errors.Select(e => e.ErrorMessage));
                    return Results.BadRequest(EndpointResponse<string>.Failure(
                        "", errors, ErrorCode.BadRequest));
                }

                RequestResult<CompleteOnboardingResponse> res = await handler.Handle(command);
                if (!res.IsSuccess)
                {
                    if (res.ErrorCode == ErrorCode.Unauthorized)
                    {
                        return Results.Json(
                            EndpointResponse<CompleteOnboardingResponse>.Failure(
                                res.Data, res.message, res.ErrorCode),
                            statusCode: StatusCodes.Status401Unauthorized);
                    }

                    if (res.ErrorCode == ErrorCode.NotFound)
                    {
                        return Results.NotFound(
                            EndpointResponse<CompleteOnboardingResponse>.Failure(
                                res.Data, res.message, res.ErrorCode));
                    }

                    return Results.BadRequest(
                        EndpointResponse<CompleteOnboardingResponse>.Failure(
                            res.Data, res.message, res.ErrorCode));
                }

                return Results.Ok(
                    EndpointResponse<CompleteOnboardingResponse>.Success(
                        res.Data, res.message));
            }).RequireAuthorization()
            .WithTags("Profile");
        }
    }
}
