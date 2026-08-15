using Hafizun.Features.PlanManagement.PlanMemorizationSession.GetByPlanId;
using Hafizun.Features.PlanManagement.PlanReviewTask.GetByPlanId;
using MediatR;

namespace Hafizun.Features.PlanManagement.Plan.GetPlanDetails
{
    /// <summary>
    /// Orchestrates the three-step read composition for GET /api/plans/{id}:
    ///
    ///   1. Load basic plan data (with ownership check) via <see cref="GetPlanDetailsQuery"/>
    ///   2. Load memorization sessions via <see cref="GetPlanMemorizationSessionsQuery"/>
    ///   3. Load review tasks via <see cref="GetPlanReviewTasksQuery"/>
    ///   4. Assemble and return <see cref="GetPlanDetailsResponse"/>
    ///
    /// Returns <c>null</c> when the plan does not exist or does not belong to the current user.
    /// </summary>
    public class GetPlanDetailsOrchestrator
    {
        private readonly IMediator _mediator;

        public GetPlanDetailsOrchestrator(IMediator mediator)
        {
            _mediator = mediator;
        }

        public async Task<GetPlanDetailsResponse?> OrchestrateAsync(
            Guid planId,
            string userId,
            CancellationToken cancellationToken = default)
        {
            // Step 1 — load basic plan data and enforce ownership
            var basicPlan = await _mediator.Send(
                new GetPlanDetailsQuery { PlanId = planId, UserId = userId },
                cancellationToken);

            if (basicPlan is null)
                return null;   // plan not found or does not belong to this user

            // Step 2 — load memorization sessions (ordered by OrderIndex)
            var sessions = await _mediator.Send(
                new GetPlanMemorizationSessionsQuery { PlanId = planId },
                cancellationToken);

            // Step 3 — load review tasks (ordered by OrderIndex)
            var reviewTasksResult = await _mediator.Send(
                new GetPlanReviewTasksQuery { PlanId = planId, UserId = userId },
                cancellationToken);

            // Step 4 — assemble final response
            return new GetPlanDetailsResponse
            {
                PlanId                    = basicPlan.PlanId,
                PlanName                  = basicPlan.PlanName,
                Status                    = basicPlan.Status,
                ConsecutiveAbsenceBalance = basicPlan.ConsecutiveAbsenceBalance,
                CreatedAt                 = basicPlan.CreatedAt,
                NextGenerationDate        = basicPlan.NextGenerationDate,
                UpdatedAt                 = basicPlan.UpdatedAt,
                MemorizationSessionDays   = basicPlan.MemorizationSessionDays,
                PagesCountPerSession      = basicPlan.PagesCountPerSession,
                MemorizationPageNumbers   = basicPlan.MemorizationPageNumbers,
                ReviewPageNumbers         = basicPlan.ReviewPageNumbers,
                MemorizationSessions      = sessions,
                ReviewTasks               = reviewTasksResult.Items
            };
        }
    }
}
