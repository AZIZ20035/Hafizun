using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;

namespace Hafizun.Features.Authentication.Login
{
    public class LoginEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapPost(ApiRoutes.Login.Get,
                async (LoginCommand command, LoginHandler handler) =>
                {
                    return await handler.Handle(command);
                })
                .WithTags("Authentication");
        }
    }
}
