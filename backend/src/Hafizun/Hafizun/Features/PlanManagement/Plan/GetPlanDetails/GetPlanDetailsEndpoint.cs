using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using System.Security.Claims;

namespace Hafizun.Features.PlanManagement.Plan.GetPlanDetails
{
    /// <summary>
    /// Minimal API endpoint: GET /api/plans/{id}
    /// Requires JWT Bearer authentication.
    /// Delegates full composition to <see cref="GetPlanDetailsOrchestrator"/>.
    /// Returns 404 when the plan does not exist or does not belong to the current user.
    /// </summary>
    public class GetPlanDetailsEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapGet(ApiRoutes.Plans.GetById,
                async (
                    Guid id,
                    GetPlanDetailsOrchestrator orchestrator,
                    ClaimsPrincipal user) =>
                {
                    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
                    if (string.IsNullOrWhiteSpace(userId))
                    {
                        return Results.Unauthorized();
                    }

                    var response = await orchestrator.OrchestrateAsync(id, userId);

                    if (response is null)
                    {
                        return Results.NotFound(
                            EndpointResponse<string>.Failure(
                                "",
                                "الخطة غير موجودة.",
                                ErrorCode.NotFound));
                    }

                    return Results.Ok(
                        EndpointResponse<GetPlanDetailsResponse>.Success(
                            response, "تم جلب تفاصيل الخطة بنجاح."));
                })
                .WithTags("Plans")
                .RequireAuthorization(new AuthorizeAttribute
                {
                    AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme
                });
        }
    }
}
