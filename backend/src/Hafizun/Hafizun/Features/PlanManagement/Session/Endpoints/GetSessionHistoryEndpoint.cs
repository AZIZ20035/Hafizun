using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Enums;
using Hafizun.Features.PlanManagement.Session.Queries;
using MediatR;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using System;

namespace Hafizun.Features.PlanManagement.Session.Endpoints
{
    public class GetSessionHistoryEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapGet(ApiRoutes.Session.History,
                async (
                    IMediator mediator,
                    Guid planId,
                    DateFilter dateFilter = DateFilter.All,
                    int pageNumber = 1,
                    int pageSize = 10) =>
                {
                    if (pageNumber < 1 || pageSize < 1)
                    {
                        return Results.BadRequest(
                            EndpointResponse<string>.Failure(
                                string.Empty,
                                "PageNumber and PageSize must be greater than zero.",
                                ErrorCode.BadRequest));
                    }

                    var query = new GetSessionHistoryQuery
                    {
                        PlanId = planId,
                        DateFilter = dateFilter,
                        PageNumber = pageNumber,
                        PageSize = pageSize
                    };

                    var result = await mediator.Send(query);

                    if (!result.IsSuccess)
                    {
                        if (result.ErrorCode == ErrorCode.Unauthorized)
                        {
                            return Results.Json(
                                EndpointResponse<PagedResponse<SessionHistoryDto>>.Failure(
                                    result.Data, result.message, result.ErrorCode),
                                statusCode: StatusCodes.Status401Unauthorized);
                        }
                        else if (result.ErrorCode == ErrorCode.NotFound)
                        {
                            return Results.NotFound(
                                EndpointResponse<PagedResponse<SessionHistoryDto>>.Failure(
                                    result.Data, result.message, result.ErrorCode));
                        }
                        else
                        {
                            return Results.BadRequest(
                                EndpointResponse<PagedResponse<SessionHistoryDto>>.Failure(
                                    result.Data, result.message, result.ErrorCode));
                        }
                    }

                    return Results.Ok(
                        EndpointResponse<PagedResponse<SessionHistoryDto>>.Success(
                            result.Data!, result.message));
                })
                .WithTags("Plans")
                .RequireAuthorization(new AuthorizeAttribute
                {
                    AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme
                });
        }
    }
}
