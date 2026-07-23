using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;

namespace Hafizun.Features.Profile.ViewProfile
{
    public class ViewProfileEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapGet(ApiRoutes.Profile.details, async (ViewProfileHandler handler) =>
            {
                RequestResult<ViewProfileResponse> res = await handler.Handle();
                if(!res.IsSuccess)
                {
                    if(res.ErrorCode == ErrorCode.Unauthorized)
                    {
                        return Results.Json(
                            EndpointResponse<ViewProfileResponse>.Failure(
                                res.Data, res.message, res.ErrorCode),
                            statusCode: StatusCodes.Status401Unauthorized);
                    }
                    else if(res.ErrorCode == ErrorCode.NotFound)
                    {
                        return Results.NotFound(
                            EndpointResponse<ViewProfileResponse>.Failure(
                                res.Data, res.message, res.ErrorCode));
                    }
                }
                return Results.Ok(
                    EndpointResponse<ViewProfileResponse>.Success(
                        res.Data, res.message));
            }).RequireAuthorization()
            .WithTags("Profile");
        }
    }
}
