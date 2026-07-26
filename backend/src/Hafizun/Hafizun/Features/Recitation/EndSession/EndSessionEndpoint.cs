using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Features.Recitation.StartSession;

namespace Hafizun.Features.Recitation.EndSession
{
    public class EndSessionEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapDelete(ApiRoutes.Recitation.EndSession, async ([AsParameters]EndSessionCommand command,
                EndSessionHandler handler,
                FluentValidation.IValidator<EndSessionCommand> validator) =>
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
                RequestResult<string> res = await handler.Handle(command);
                if (!res.IsSuccess)
                {
                    if (res.ErrorCode == ErrorCode.Unauthorized)
                    {
                        return Results.Json(
                            EndpointResponse<string>.Failure(
                                res.Data, res.message, res.ErrorCode),
                            statusCode: StatusCodes.Status401Unauthorized);
                    }
                    else if (res.ErrorCode == ErrorCode.NotFound)
                    {
                        return Results.NotFound(
                            EndpointResponse<string>.Failure(
                                res.Data, res.message, res.ErrorCode));
                    }
                    else
                    {
                        return Results.BadRequest(
                            EndpointResponse<string>.Failure(
                                res.Data, res.message, res.ErrorCode));
                    }
                }
                return Results.Ok(
                    EndpointResponse<string>.Success(
                        res.Data, res.message));
            }).RequireAuthorization()
            .WithTags("Recitation");
        }
    }
}
