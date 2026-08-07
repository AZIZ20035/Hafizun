using FluentValidation;
using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using System.Security.Claims;

namespace Hafizun.Features.PlanManagement.Plan.EditPlan
{
    public class EditPlanEndpoint : IEndpoint
    {
        public void MapEndpoint(IEndpointRouteBuilder app)
        {
            app.MapPut(ApiRoutes.Plans.Edit,
                async (
                    Guid id,
                    EditPlanRequest request,
                    EditPlanOrchestrator orchestrator,
                    IValidator<EditPlanCommand> validator,
                    ClaimsPrincipal user) =>
                {
                    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
                    if (string.IsNullOrWhiteSpace(userId))
                    {
                        return Results.Unauthorized();
                    }

                    var command = new EditPlanCommand
                    {
                        PlanId = id,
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

                    if (response is null)
                    {
                        return Results.NotFound(
                            EndpointResponse<string>.Failure(
                                "",
                                "الخطة غير موجودة أو تم حذفها بالفعل.",
                                ErrorCode.NotFound));
                    }

                    return Results.Ok(
                        EndpointResponse<EditPlanResponse>.Success(
                            response,
                            "تم تحديث الخطة بنجاح."));
                })
                .WithTags("Plans")
                .RequireAuthorization(new AuthorizeAttribute { AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme });
        }
    }
}