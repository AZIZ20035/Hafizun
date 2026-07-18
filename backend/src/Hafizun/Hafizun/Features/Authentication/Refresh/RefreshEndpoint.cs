using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Models;

namespace Hafizun.Features.Authentication.Refresh
{
    public class RefreshEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapPost(ApiRoutes.Refresh.Get,
                async (RefreshCommand command, RefreshHandler handler) =>
                {
                    RequestResult<RefreshResponse>res = await handler.Handle(command);
                    if (!res.IsSuccess) 
                    {
                        return Results.Json(EndpointResponse<RefreshResponse>.Failure(
                            res.Data, res.message, res.ErrorCode),
                            statusCode: StatusCodes.Status401Unauthorized
                            );
                    }

                    return Results.Ok(EndpointResponse<RefreshResponse>.Success(
                        res.Data, res.message));
                }).WithTags("Authentication");
        }
    }
}
