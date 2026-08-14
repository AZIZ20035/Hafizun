using Hafizun.Features.PlanManagement.Plan.GetPlanDetails;
using Hafizun.Features.PlanManagement.PlanMemorizationSession.Edit;
using Hafizun.Features.PlanManagement.PlanReviewTask.Distant.Edit;
using Hafizun.Persistence;
using MediatR;

namespace Hafizun.Features.PlanManagement.Plan.EditPlan
{
    public class EditPlanOrchestrator
    {
        private readonly IMediator _mediator;
        private readonly AppDbContext _context;
        private readonly GetPlanDetailsOrchestrator _getPlanDetailsOrchestrator;

        public EditPlanOrchestrator(
            IMediator mediator,
            AppDbContext context,
            GetPlanDetailsOrchestrator getPlanDetailsOrchestrator)
        {
            _mediator = mediator;
            _context = context;
            _getPlanDetailsOrchestrator = getPlanDetailsOrchestrator;
        }

        public async Task<EditPlanResponse?> OrchestrateAsync(
            EditPlanCommand command,
            CancellationToken cancellationToken = default)
        {
            using var transaction = await _context.Database.BeginTransactionAsync(cancellationToken);

            try
            {
                var planResult = await _mediator.Send(command, cancellationToken);
                if (planResult == null)
                {
                    await transaction.RollbackAsync(cancellationToken);
                    return null;
                }

                await _mediator.Send(new EditMemorizationSessionsCommand
                {
                    PlanId = command.PlanId,
                    UserId = command.UserId,
                    ResolvedMemorizationPages = planResult.ResolvedMemorizationPages,
                    PagesPerSession = planResult.PagesPerSession,
                    MemorizationSessionDays = planResult.MemorizationSessionDays
                }, cancellationToken);

                await _mediator.Send(new EditReviewTasksCommand
                {
                    PlanId = command.PlanId,
                    UserId = command.UserId,
                    ResolvedReviewPages = planResult.ResolvedReviewPages
                }, cancellationToken);

                await _context.SaveChangesAsync(cancellationToken);

                var details = await _getPlanDetailsOrchestrator.OrchestrateAsync(
                    command.PlanId,
                    command.UserId,
                    cancellationToken);

                if (details == null)
                {
                    await transaction.RollbackAsync(cancellationToken);
                    return null;
                }

                await transaction.CommitAsync(cancellationToken);

                return new EditPlanResponse
                {
                    PlanId = details.PlanId,
                    PlanName = details.PlanName,
                    Status = details.Status,
                    CreatedAt = details.CreatedAt,
                    NextGenerationDate = details.NextGenerationDate,
                    UpdatedAt = details.UpdatedAt,
                    MemorizationSessionDays = details.MemorizationSessionDays,
                    PagesCountPerSession = details.PagesCountPerSession,
                    MemorizationPageNumbers = details.MemorizationPageNumbers,
                    ReviewPageNumbers = details.ReviewPageNumbers,
                    MemorizationSessions = details.MemorizationSessions,
                    ReviewTasks = details.ReviewTasks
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