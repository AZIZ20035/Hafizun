using Hafizun.Features.PlanManagement.PlanMemorizationSession.Create;
using Hafizun.Features.PlanManagement.PlanReviewTask.Distant.Create;
using Hafizun.Persistence;
using MediatR;

namespace Hafizun.Features.PlanManagement.Plan.CreatePlan
{
   
    // 1. Send CreatePlanCommand  → creates the plan and resolves pages
    // 2. Send CreateReviewTaskCommand → creates review tasks from resolved pages
    // 3. Send CreateMemorizationSessionCommand → creates sessions from resolved pages
 
    public class CreatePlanOrchestrator
    {
        private readonly IMediator _mediator;
        private readonly AppDbContext _context;

        public CreatePlanOrchestrator(IMediator mediator, AppDbContext context)
        {
            _mediator = mediator;
            _context = context;
        }

        public async Task<CreatePlanResponse> OrchestrateAsync(
            CreatePlanCommand command,
            CancellationToken cancellationToken = default)
        {
            using var transaction = await _context.Database.BeginTransactionAsync(cancellationToken);
            try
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
                    PagesPerSession = planResult.PagesPerSession,
                    MemorizationSessionDays = planResult.MemorizationSessionDays
                }, cancellationToken);

                await _context.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);

                return new CreatePlanResponse
                {
                    PlanId = planResult.PlanId,
                    SessionCount = sessionIds.Count,
                    ReviewTaskCount = reviewTaskIds.Count,
                    MemorizationSessionDays = planResult.MemorizationSessionDays
                };
            }
            catch
            {
                await transaction.RollbackAsync(cancellationToken);
                throw;
            }
        }
    }
}
