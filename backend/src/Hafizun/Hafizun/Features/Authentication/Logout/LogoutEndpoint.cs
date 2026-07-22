using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Models;

namespace Hafizun.Features.Authentication.Logout
{
    public class LogoutEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapGet(ApiRoutes.Logout.Get, async (LogoutHandler handler) =>
            {
                RequestResult<string> res = await handler.Handle();
                if (!res.IsSuccess)
                {
                    return Results.Json(EndpointResponse<string>.Failure(
                        res.Data, res.message, res.ErrorCode),
                        statusCode: StatusCodes.Status401Unauthorized);
                }

                return Results.Ok(EndpointResponse<string>.Success(res.Data, res.message));
            }).RequireAuthorization()
            .WithTags("Authentication");
            
        }
    }
}
