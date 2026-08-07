using Hafizun.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;
using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;

namespace Hafizun.Features.PlanManagement.PlanReviewTask.Distant.Delete
{
    public class DeleteReviewTasksHandler : IRequestHandler<DeleteReviewTasksCommand, int>
    {
        private readonly AppDbContext _context;

        public DeleteReviewTasksHandler(AppDbContext context)
        {
            _context = context;
        }

        public async Task<int> Handle(DeleteReviewTasksCommand request, CancellationToken cancellationToken)
        {
            // Verify plan ownership and existence first
            var planExists = await _context.Plans
                .AnyAsync(p => p.Id == request.PlanId && p.UserId == request.UserId && !p.IsDeleted, cancellationToken);

            if (!planExists)
            {
                return 0;
            }

            var tasks = await _context.PlanReviewTasks
                .Where(t => t.PlanId == request.PlanId && !t.IsDeleted)
                .ToListAsync(cancellationToken);

            if (tasks.Count == 0)
            {
                return 0;
            }

            var now = DateTime.UtcNow;
            foreach (var task in tasks)
            {
                task.IsDeleted = true;
                task.DeletedAt = now;
            }

            return tasks.Count;
        }
    }
}
