using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Models;

namespace Hafizun.Features.Authentication.Login
{
    public class LoginEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapPost(ApiRoutes.Login.Get,
                async (LoginCommand command, LoginHandler handler) =>
                {
                    RequestResult<LoginResponse> res = await handler.Handle(command);
                    if (!res.IsSuccess)
                    {
						return Results.BadRequest(EndpointResponse<LoginResponse>.Failure(res.Data, res.message,res.ErrorCode));
					}
					return Results.Ok(EndpointResponse<LoginResponse>.Success(res.Data,res.message));
                })
                .WithTags("Authentication");
        }
    }
}
