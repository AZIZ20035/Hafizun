using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;

namespace Hafizun.Features.Authentication.ResetPassword
{
    public class ResetPasswordEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapPost(ApiRoutes.ResetPassword.Post,
                async (ResetPasswordCommand command,
                       ResetPasswordHandler handler,
                       FluentValidation.IValidator<ResetPasswordCommand> validator) =>
                {
                    var validationResult = await validator.ValidateAsync(command);
                    if (!validationResult.IsValid)
                    {
                        var errors = string.Join(" ", validationResult.Errors.Select(e => e.ErrorMessage));
                        return Results.BadRequest(EndpointResponse<string>.Failure(
                            string.Empty, errors, ErrorCode.BadRequest));
                    }

                    var result = await handler.Handle(command);
                    if (!result.IsSuccess)
                    {
                        return Results.BadRequest(EndpointResponse<string>.Failure(
                            result.Data, result.message, result.ErrorCode));
                    }

                    return Results.Ok(EndpointResponse<string>.Success(result.Data, result.message));
                })
                .WithTags("Authentication")
                .AllowAnonymous();
        }
    }
}
