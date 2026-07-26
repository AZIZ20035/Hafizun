using Hafizun.Domain.Enums;
using Hafizun.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.PlanManagement.PlanReviewTask.Distant.Commands
{
    /// <summary>
    /// Creates exactly 7 FarReview tasks for the given plan, dividing all resolved review pages among them.
    /// Business rule: all review tasks are currently FarReview.
    /// </summary>
    public class CreateReviewTaskHandler : IRequestHandler<CreateReviewTaskCommand, List<Guid>>
    {
        private readonly AppDbContext _context;

        public CreateReviewTaskHandler(AppDbContext context)
        {
            _context = context;
        }

        public async Task<List<Guid>> Handle(CreateReviewTaskCommand request, CancellationToken cancellationToken)
        {
            var createdIds = new List<Guid>();
            var pages = request.ResolvedReviewPages;

            if (pages.Count == 0)
                return createdIds;

            // Find the maximum OrderIndex for the given PlanId to increment sequentially
            int maxOrderIndex = await _context.PlanReviewTasks
                .Where(t => t.PlanId == request.PlanId)
                .Select(t => (int?)t.OrderIndex)
                .MaxAsync(cancellationToken) ?? 0;

            var creationTime = DateTime.UtcNow;

            int totalPages = pages.Count;
            int taskCount = 7;
            int pagesPerTask = totalPages / taskCount;
            int remainder = totalPages % taskCount;

            int pageIndex = 0;
            for (int i = 0; i < taskCount; i++)
            {
                int taskPageCount = (remainder > 0 && i < remainder)
                    ? pagesPerTask + 1
                    : pagesPerTask;

                taskPageCount = Math.Min(taskPageCount, totalPages - pageIndex);

                if (taskPageCount <= 0)
                    continue;

                var taskPages = pages.Skip(pageIndex).Take(taskPageCount).ToList();
                pageIndex += taskPageCount;

                var reviewTask = new Domain.Entities.PlanReviewTask
                {
                    Id = Guid.NewGuid(),
                    PlanId = request.PlanId,
                    ReviewType = ReviewType.FarReview,
                    OrderIndex = maxOrderIndex + i + 1,
                    Pages = taskPages,
                    Status = PlanItemStatus.Locked,
                    CompletedAt = null,
                    CreatedAt = creationTime,
                    AvailableAt = creationTime.AddDays(i),
                    ExpireAt = creationTime.AddDays(7)
                };

                _context.PlanReviewTasks.Add(reviewTask);
                createdIds.Add(reviewTask.Id);
            }

            return createdIds;
        }
    }
}
