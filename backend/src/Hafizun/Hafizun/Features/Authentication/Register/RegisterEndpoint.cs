using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;

namespace Hafizun.Features.Authentication.Register
{
    public class RegisterEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapPost(ApiRoutes.Register.Get,
                async (RegisterCommand command, RegisterHandler handler) =>
                {
                    return await handler.Handle(command);
                });
        }
    }
}
