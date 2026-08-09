using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using MediatR;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using System;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.Http;

namespace Hafizun.Features.PlanManagement.Plan.GetReflectionReport
{
    public class GetReflectionReportEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapGet(ApiRoutes.Plans.GetReflectionReport,
                async (
                    Guid planId,
                    IMediator mediator,
                    ClaimsPrincipal user) =>
                {
                    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
                    if (string.IsNullOrWhiteSpace(userId))
                    {
                        return Results.Unauthorized();
                    }

                    var query = new GetReflectionReportQuery(planId, userId);
                    var result = await mediator.Send(query);

                    if (!result.IsSuccess)
                    {
                        if (result.ErrorCode == ErrorCode.NotFound)
                        {
                            return Results.NotFound(
                                EndpointResponse<ReflectionReportResponse?>.Failure(
                                    null,
                                    result.message,
                                    result.ErrorCode));
                        }

                        return Results.BadRequest(
                            EndpointResponse<ReflectionReportResponse?>.Failure(
                                null,
                                result.message,
                                result.ErrorCode));
                    }

                    return Results.Ok(
                        EndpointResponse<ReflectionReportResponse>.Success(
                            result.Data,
                            result.message));
                })
                .WithTags("Plans")
                .RequireAuthorization(new AuthorizeAttribute
                {
                    AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme
                });
        }
    }
}
