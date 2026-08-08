using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using System;
using System.Security.Claims;
using System.Threading.Tasks;

namespace Hafizun.Features.PlanManagement.Plan.DeletePlan
{
    /// <summary>
    /// Minimal API endpoint: DELETE /api/plans/{id}
    /// Requires JWT Bearer authentication.
    /// Delegates deletion flow to <see cref="DeletePlanOrchestrator"/>.
    /// Returns 404 when the plan does not exist, belongs to another user, or is already deleted.
    /// </summary>
    public class DeletePlanEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapDelete(ApiRoutes.Plans.Delete,
                async (
                    Guid id,
                    DeletePlanOrchestrator orchestrator,
                    ClaimsPrincipal user) =>
                {
                    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
                    if (string.IsNullOrWhiteSpace(userId))
                    {
                        return Results.Unauthorized();
                    }

                    var command = new DeletePlanCommand
                    {
                        PlanId = id,
                        UserId = userId
                    };

                    var response = await orchestrator.OrchestrateAsync(command);

                    if (response is null)
                    {
                        return Results.NotFound(
                            EndpointResponse<string>.Failure(
                                "",
                                "الخطة غير موجودة أو تم حذفها بالفعل.",
                                ErrorCode.NotFound));
                    }

                    return Results.Ok(
                        EndpointResponse<DeletePlanResponse>.Success(
                            response, "تم حذف الخطة بنجاح."));
                })
                .WithTags("Plans")
                .RequireAuthorization(new AuthorizeAttribute
                {
                    AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme
                });
        }
    }
}
