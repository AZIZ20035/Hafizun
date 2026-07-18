using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;

namespace Hafizun.Features.Authentication.Register
{
    public class RegisterEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapPost(ApiRoutes.Register.Get,
                async (RegisterCommand command, RegisterHandler handler, FluentValidation.IValidator<RegisterCommand> validator) =>
                {
                    var validationResult = await validator.ValidateAsync(command);
                    if (!validationResult.IsValid)
                    {
                        var errors = validationResult.Errors.Select(e => e.ErrorMessage).ToList();
                        return Results.BadRequest(new { Errors = errors });
                    }

                    return await handler.Handle(command);
                })
                .WithTags("Authentication");
        }
    }
}
