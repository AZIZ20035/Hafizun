using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Features.Profile.EditProfile;

namespace Hafizun.Features.Profile.ProfileDetails
{
    public class EditProfileEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapPut(ApiRoutes.Profile.edit, async (EditProfileCommand command, 
                EditProfileHandler handler,
                FluentValidation.IValidator<EditProfileCommand> validator) =>
            {
                var validationResult = await validator.ValidateAsync(command);
                if (!validationResult.IsValid)
                {
                    var errors = string.Join(" ", validationResult.Errors.Select(e => e.ErrorMessage));
                    return Results.BadRequest(EndpointResponse<string>.Failure(
                        "", errors, ErrorCode.BadRequest));
                }
                RequestResult<EditProfileResponse> res = await handler.Handle(command);
                if (!res.IsSuccess)
                {
                    if(res.ErrorCode == ErrorCode.Unauthorized)
                    {
                        return Results.Json(
                            EndpointResponse<EditProfileResponse>.Failure(
                                res.Data,
                                res.message,
                                res.ErrorCode
                            ),
                            statusCode: StatusCodes.Status401Unauthorized
                        );
                    }
                    else if(res.ErrorCode == ErrorCode.NotFound)
                    {
                        return Results.NotFound(
                            EndpointResponse<EditProfileResponse>.Failure(
                                res.Data,
                                res.message,
                                res.ErrorCode
                            )
                        );
                    }
                    else
                    {
                        return Results.BadRequest(
                            EndpointResponse<EditProfileResponse>.Failure(
                                res.Data,
                                res.message,
                                res.ErrorCode
                            )
                        );
                    }
                }
                return Results.Ok(
                    EndpointResponse<EditProfileResponse>.Success(
                        res.Data,
                        res.message
                    )
                );
            }).RequireAuthorization()
            .WithTags("Profile");
        }
    }
}
