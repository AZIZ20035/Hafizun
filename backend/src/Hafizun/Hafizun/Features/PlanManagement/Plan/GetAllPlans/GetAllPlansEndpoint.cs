using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Models;
using MediatR;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using System.Security.Claims;

namespace Hafizun.Features.PlanManagement.Plan.GetAllPlans
{
    /// <summary>
    /// Minimal API endpoint: GET /api/plans
    /// Requires JWT Bearer authentication.
    /// Extracts the current user id from claims and returns that user's plan summaries.
    /// </summary>
    public class GetAllPlansEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapGet(ApiRoutes.Plans.GetAll,
                async (
                    IMediator mediator,
                    ClaimsPrincipal user) =>
                {
                    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
                    if (string.IsNullOrWhiteSpace(userId))
                    {
                        return Results.Unauthorized();
                    }

                    var query = new GetAllPlansQuery { UserId = userId };
                    var plans = await mediator.Send(query);

                    return Results.Ok(
                        EndpointResponse<List<GetAllPlansResponse>>.Success(
                            plans, "تم جلب الخطط بنجاح."));
                })
                .WithTags("Plans")
                .RequireAuthorization(new AuthorizeAttribute
                {
                    AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme
                });
        }
    }
}
