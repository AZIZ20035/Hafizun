using Hafizun.Features.Plans.PlanMemorizationSession.Commands;
using Hafizun.Features.Plans.PlanReviewTask.Commands;
using MediatR;

namespace Hafizun.Features.Plans.CreatePlan
{
   
    // 1. Send CreatePlanCommand  → creates the plan and resolves pages
    // 2. Send CreateReviewTaskCommand → creates review tasks from resolved pages
    // 3. Send CreateMemorizationSessionCommand → creates sessions from resolved pages
 
    public class CreatePlanOrchestrator
    {
        private readonly IMediator _mediator;

        public CreatePlanOrchestrator(IMediator mediator)
        {
            _mediator = mediator;
        }

        public async Task<CreatePlanResponse> OrchestrateAsync(
            CreatePlanCommand command,
            CancellationToken cancellationToken = default)
        {
            var planResult = await _mediator.Send(command, cancellationToken);

            var reviewTaskIds = await _mediator.Send(new CreateReviewTaskCommand
            {
                PlanId = planResult.PlanId,
                ResolvedReviewPages = planResult.ResolvedReviewPages
            }, cancellationToken);

            var sessionIds = await _mediator.Send(new CreateMemorizationSessionCommand
            {
                PlanId = planResult.PlanId,
                ResolvedMemorizationPages = planResult.ResolvedMemorizationPages,
                PagesPerSession = planResult.PagesPerSession
            }, cancellationToken);



            return new CreatePlanResponse
            {
                PlanId = planResult.PlanId,
                SessionCount = sessionIds.Count,
                ReviewTaskCount = reviewTaskIds.Count,
                MemorizationSessionDays = planResult.MemorizationSessionDays
            };
        }
    }
}
