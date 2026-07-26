using FluentValidation;
using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using System.Security.Claims;

namespace Hafizun.Features.PlanManagement.Plan.CreatePlan
{
    /// <summary>
    /// Minimal API endpoint: POST /api/plans
    /// Validates the request, extracts the authenticated user ID from JWT claims,
    /// builds the CreatePlanCommand, and delegates to the orchestrator.
    /// </summary>
    public class CreatePlanEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapPost(ApiRoutes.Plans.Create,
                async (
                    CreatePlanRequest request,
                    CreatePlanOrchestrator orchestrator,
                    IValidator<CreatePlanCommand> validator,
                    ClaimsPrincipal user) =>
                {
                    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
                    if (string.IsNullOrWhiteSpace(userId))
                    {
                        return Results.Unauthorized();
                    }

                    var command = new CreatePlanCommand
                    {
                        UserId = userId,
                        PlanName = request.PlanName,
                        MemorizationSessionDays = request.MemorizationSessionDays,
                        PagesCountPerSession = request.PagesCountPerSession,
                        MemorizationSurahIds = request.MemorizationSurahIds,
                        MemorizationJuzNumbers = request.MemorizationJuzNumbers,
                        MemorizationPageRanges = request.MemorizationPageRanges,
                        ReviewSurahIds = request.ReviewSurahIds,
                        ReviewJuzNumbers = request.ReviewJuzNumbers,
                        ReviewPageRanges = request.ReviewPageRanges
                    };

                    var validationResult = await validator.ValidateAsync(command);
                    if (!validationResult.IsValid)
                    {
                        var errors = string.Join(" ", validationResult.Errors.Select(e => e.ErrorMessage));
                        return Results.BadRequest(
                            EndpointResponse<string>.Failure("", errors, ErrorCode.BadRequest));
                    }

                    var response = await orchestrator.OrchestrateAsync(command);

                    return Results.Ok(
                        EndpointResponse<CreatePlanResponse>.Success(response, "تم إنشاء الخطة بنجاح."));
                })
                .WithTags("Plans")
                .RequireAuthorization(new AuthorizeAttribute { AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme });
        }
    }
}
