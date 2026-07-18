using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using System.Reflection.Metadata.Ecma335;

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
                        var errors = string.Join(" ", validationResult.Errors.Select(e => e.ErrorMessage));
                        return Results.BadRequest(EndpointResponse<string>.Failure(
                            "", errors, ErrorCode.BadRequest));
                    }
                    RequestResult<string>res = await handler.Handle(command);
                    if (!res.IsSuccess)
                    {
                        return Results.BadRequest(EndpointResponse<string>.Failure(
                            res.Data, res.message, res.ErrorCode));
                    }
                    return Results.Ok(EndpointResponse<string>.Success(
                        res.Data, res.message));
                })
                .WithTags("Authentication");
        }
    }
}
