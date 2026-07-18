using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;

namespace Hafizun.Features.Authentication.ConfirmEmail
{
    public class ConfirmEmailEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapGet(ApiRoutes.ConfirmEmail.Get,
                async ([AsParameters] ConfirmEmailCommand command, ConfirmEmailHandler handler) =>
                {
                    return await handler.Handle(command);
                })
                .WithTags("Authentication");
        }
    }
}
