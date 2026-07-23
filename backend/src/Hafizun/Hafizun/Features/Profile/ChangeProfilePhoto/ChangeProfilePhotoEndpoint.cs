using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Microsoft.AspNetCore.Mvc;

namespace Hafizun.Features.Profile.ChangeProfilePhoto
{
    public class ChangeProfilePhotoEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapPut(ApiRoutes.Profile.image, async ([FromForm]ChangeProfilePhotoCommand command,
                ChangeProfilePhotoHandler handler,
                FluentValidation.IValidator<ChangeProfilePhotoCommand> validator) =>
            {
                var validationResult = await validator.ValidateAsync(command);
                if (!validationResult.IsValid)
                {
                    var errors = string.Join(" ", validationResult.Errors.Select(e => e.ErrorMessage));
                    return Results.BadRequest(EndpointResponse<string>.Failure(
                        "", errors, ErrorCode.BadRequest));
                }
                RequestResult<ChangeProfilePhotoResponse> res = await handler.Handle(command);
                if (!res.IsSuccess)
                {
                    if(res.ErrorCode == ErrorCode.Unauthorized)
                    {
                        return Results.Json(
                            EndpointResponse<string>.Failure(
                                "",
                                res.message,
                                res.ErrorCode),
                            statusCode: StatusCodes.Status401Unauthorized);
                    }
                    else if (res.ErrorCode == ErrorCode.NotFound)
                    {
                        return Results.NotFound(EndpointResponse<string>.Failure(
                            "", res.message, res.ErrorCode));
                    }
                    else
                        if (res.ErrorCode == ErrorCode.InternalServerError)
                    {
                        return Results.InternalServerError(EndpointResponse<string>.Failure(
                            "", res.message, res.ErrorCode));
                    }
                }
                return Results.Ok(EndpointResponse<ChangeProfilePhotoResponse>.Success(
                    res.Data, res.message));
            }).RequireAuthorization()
            .DisableAntiforgery()
            .WithTags("Profile");
        }
    }
}
