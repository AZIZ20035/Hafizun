using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Models;
using Hafizun.Domain.Enums;
using MediatR;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using System.Security.Claims;

namespace Hafizun.Features.PlanManagement.Plan.GetAllPlans
{
    /// <summary>
    /// Minimal API endpoint: GET /api/plans
    /// Requires JWT Bearer authentication.
    /// Extracts the current user id from claims and returns that user's paginated/filtered plan summaries.
    /// </summary>
    public class GetAllPlansEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapGet(ApiRoutes.Plans.GetAll,
                async (
                    IMediator mediator,
                    ClaimsPrincipal user,
                    string? search,
                    PlanStatus? status,
                    string? remainingWeeksFilter,
                    string? sortBy,
                    string? sortDirection,
                    int? page,
                    int? pageSize) =>
                {
                    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
                    if (string.IsNullOrWhiteSpace(userId))
                    {
                        return Results.Unauthorized();
                    }

                    var query = new GetAllPlansQuery
                    {
                        UserId = userId,
                        Search = search,
                        Status = status,
                        RemainingWeeksFilter = remainingWeeksFilter,
                        SortBy = sortBy,
                        SortDirection = sortDirection,
                        Page = page ?? 1,
                        PageSize = pageSize ?? 9
                    };
                    var plans = await mediator.Send(query);

                    return Results.Ok(
                        EndpointResponse<GetAllPlansPagedResponse>.Success(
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
