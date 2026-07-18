using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;

namespace Hafizun.Features.Authentication.Refresh
{
    public class RefreshEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapPost(ApiRoutes.Refresh.Get,
                async (RefreshCommand command, RefreshHandler handler) =>
                {
                    return await handler.Handle(command);
                }).WithTags("Authentication");
        }
    }
}
