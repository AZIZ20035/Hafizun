using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;

namespace Hafizun.Features.Quran.GetSurahs
{
    public class GetSurahsEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapGet(ApiRoutes.Quran.GetSurahs, async (GetSurahsHandler handler) =>
            {
                RequestResult<List<GetSurahsResponse>> res = await handler.Handle();
                if (!res.IsSuccess)
                {
                    if (res.ErrorCode == ErrorCode.Unauthorized)
                    {
                        return Results.Json(
                            EndpointResponse<List<GetSurahsResponse>>.Failure(
                                res.Data, res.message, res.ErrorCode),
                            statusCode: StatusCodes.Status401Unauthorized);
                    }
                    else if (res.ErrorCode == ErrorCode.NotFound)
                    {
                        return Results.NotFound(
                            EndpointResponse<List<GetSurahsResponse>>.Failure(
                                res.Data, res.message, res.ErrorCode));
                    }
                }
                return Results.Ok(
                    EndpointResponse<List<GetSurahsResponse>>.Success(
                        res.Data, res.message));
            }).RequireAuthorization()
            .WithTags("Quran");
        }
    }
}
