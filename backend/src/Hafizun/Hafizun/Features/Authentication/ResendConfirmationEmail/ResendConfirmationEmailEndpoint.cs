using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;

namespace Hafizun.Features.Authentication.ResendConfirmationEmail
{
    public class ResendConfirmationEmailEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapPost(ApiRoutes.ConfirmEmail.Resend,
                async (ResendConfirmationEmailCommand command, ResendConfirmationEmailHandler handler) =>
                {
                    return await handler.Handle(command);
                })
                .WithTags("Authentication");
        }
    }
}
