using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Features.Quran.GetSurahs;

namespace Hafizun.Features.Quran.GetAyahs
{
    public class GetAyahsEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapGet(ApiRoutes.Quran.GetAyahs, async ([AsParameters]GetAyahsQuery query,
                GetAyahsHandler handler,
                FluentValidation.IValidator<GetAyahsQuery> validator) =>
            {
                var validationResult = await validator.ValidateAsync(query);
                if (!validationResult.IsValid)
                {
                    var errors = string.Join(" ",
                        validationResult.Errors.Select(e => e.ErrorMessage));

                    return Results.BadRequest(
                        EndpointResponse<string>.Failure(
                            "",
                            errors,
                            ErrorCode.BadRequest));
                }

                RequestResult<List<GetAyahsResponse>> res = await handler.Handle(query);
                if (!res.IsSuccess)
                {
                    if (res.ErrorCode == ErrorCode.Unauthorized)
                    {
                        return Results.Json(
                            EndpointResponse<List<GetAyahsResponse>>.Failure(
                                res.Data, res.message, res.ErrorCode),
                            statusCode: StatusCodes.Status401Unauthorized);
                    }
                    else if (res.ErrorCode == ErrorCode.NotFound)
                    {
                        return Results.NotFound(
                            EndpointResponse<List<GetAyahsResponse>>.Failure(
                                res.Data, res.message, res.ErrorCode));
                    }
                    else
                    {
                        return Results.BadRequest(
                            EndpointResponse<List<GetAyahsResponse>>.Failure(
                                res.Data, res.message, res.ErrorCode));
                    }
                }
                return Results.Ok(
                    EndpointResponse<List<GetAyahsResponse>>.Success(
                        res.Data, res.message));
            }).RequireAuthorization()
            .WithTags("Quran");
        }
    }
}
