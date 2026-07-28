using Hafizun.Features.PlanManagement.PlanMemorizationSession.Delete;
using Hafizun.Features.PlanManagement.PlanReviewTask.Distant.Delete;
using Hafizun.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;
using System;
using System.Threading;
using System.Threading.Tasks;

namespace Hafizun.Features.PlanManagement.Plan.DeletePlan
{
    public class DeletePlanOrchestrator
    {
        private readonly IMediator _mediator;
        private readonly AppDbContext _context;

        public DeletePlanOrchestrator(IMediator mediator, AppDbContext context)
        {
            _mediator = mediator;
            _context = context;
        }

        public async Task<DeletePlanResponse?> OrchestrateAsync(
            DeletePlanCommand command,
            CancellationToken cancellationToken = default)
        {
            // Start transaction
            using var transaction = await _context.Database.BeginTransactionAsync(cancellationToken);
            try
            {
                // Check if Plan exists and belongs to the user before doing anything
                var planExists = await _context.Plans
                    .AnyAsync(p => p.Id == command.PlanId && p.UserId == command.UserId && !p.IsDeleted, cancellationToken);

                if (!planExists)
                {
                    return null;
                }

                // 1. Delete Memorization Sessions
                var deletedSessionsCount = await _mediator.Send(new DeleteMemorizationSessionsCommand
                {
                    PlanId = command.PlanId,
                    UserId = command.UserId
                }, cancellationToken);

                // 2. Delete Review Tasks
                var deletedReviewTasksCount = await _mediator.Send(new DeleteReviewTasksCommand
                {
                    PlanId = command.PlanId,
                    UserId = command.UserId
                }, cancellationToken);

                // 3. Delete Plan itself
                var deletePlanSuccess = await _mediator.Send(command, cancellationToken);

                if (!deletePlanSuccess)
                {
                    await transaction.RollbackAsync(cancellationToken);
                    return null;
                }

                await _context.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);

                return new DeletePlanResponse
                {
                    PlanId = command.PlanId,
                    DeletedSessionsCount = deletedSessionsCount,
                    DeletedReviewTasksCount = deletedReviewTasksCount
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
