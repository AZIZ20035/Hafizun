using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Features.Quran.GetAyahs;
using static Microsoft.EntityFrameworkCore.DbLoggerCategory;

namespace Hafizun.Features.Recitation.StartSession
{
    public class StartSessionEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapPost(ApiRoutes.Recitation.StartSession, async (StartSessionCommand command,
                StartSessionHandler handler,
                FluentValidation.IValidator<StartSessionCommand> validator) =>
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
                RequestResult<StartSessionResponse> res = await handler.Handle(command);
                if (!res.IsSuccess)
                {
                    if (res.ErrorCode == ErrorCode.Unauthorized)
                    {
                        return Results.Json(
                            EndpointResponse<StartSessionResponse>.Failure(
                                res.Data, res.message, res.ErrorCode),
                            statusCode: StatusCodes.Status401Unauthorized);
                    }
                    else if (res.ErrorCode == ErrorCode.NotFound)
                    {
                        return Results.NotFound(
                            EndpointResponse<StartSessionResponse>.Failure(
                                res.Data, res.message, res.ErrorCode));
                    }
                    else
                    {
                        return Results.BadRequest(
                            EndpointResponse<StartSessionResponse>.Failure(
                                res.Data, res.message, res.ErrorCode));
                    }
                }
                return Results.Ok(
                    EndpointResponse<StartSessionResponse>.Success(
                        res.Data, res.message));
            }).RequireAuthorization()
            .WithTags("Recitation");
        }
    }
}
