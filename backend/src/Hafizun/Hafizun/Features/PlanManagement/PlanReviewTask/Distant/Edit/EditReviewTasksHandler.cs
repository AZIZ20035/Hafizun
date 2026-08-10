using Hafizun.Domain.Enums;
using Hafizun.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.PlanManagement.PlanReviewTask.Distant.Edit
{
    public class EditReviewTasksHandler : IRequestHandler<EditReviewTasksCommand, EditReviewTasksResponse>
    {
        private readonly AppDbContext _context;

        public EditReviewTasksHandler(AppDbContext context)
        {
            _context = context;
        }

        public async Task<EditReviewTasksResponse> Handle(EditReviewTasksCommand request, CancellationToken cancellationToken)
        {
            var planExists = await _context.Plans
                .AnyAsync(p => p.Id == request.PlanId && p.UserId == request.UserId && !p.IsDeleted, cancellationToken);

            if (!planExists)
            {
                return new EditReviewTasksResponse();
            }

            var now = DateTime.UtcNow;

            var activeTasks = await _context.PlanReviewTasks
                .Where(t => t.PlanId == request.PlanId && !t.IsDeleted)
                .ToListAsync(cancellationToken);

            foreach (var task in activeTasks)
            {
                task.IsDeleted = true;
                task.DeletedAt = now;
            }

            if (request.ResolvedReviewPages.Count == 0)
            {
                return new EditReviewTasksResponse
                {
                    DeletedTaskCount = activeTasks.Count
                };
            }

            int maxOrderIndex = await _context.PlanReviewTasks
                .Where(t => t.PlanId == request.PlanId)
                .Select(t => (int?)t.OrderIndex)
                .MaxAsync(cancellationToken) ?? 0;

            var createdIds = new List<Guid>();
            var pages = request.ResolvedReviewPages;

            int totalPages = pages.Count;
            int taskCount = 7;
            int pagesPerTask = totalPages / taskCount;
            int remainder = totalPages % taskCount;

            int pageIndex = 0;
            var creationTime = now;

            for (int i = 0; i < taskCount; i++)
            {
                int taskPageCount = (remainder > 0 && i < remainder)
                    ? pagesPerTask + 1
                    : pagesPerTask;

                taskPageCount = Math.Min(taskPageCount, totalPages - pageIndex);

                if (taskPageCount <= 0)
                {
                    continue;
                }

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

            return new EditReviewTasksResponse
            {
                DeletedTaskCount = activeTasks.Count,
                CreatedTaskCount = createdIds.Count,
                CreatedTaskIds = createdIds
            };
        }
    }
}