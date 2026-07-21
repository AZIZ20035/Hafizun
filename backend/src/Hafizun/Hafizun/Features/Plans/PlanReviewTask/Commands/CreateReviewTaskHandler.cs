using Hafizun.Domain.Enums;
using Hafizun.Persistence;
using MediatR;

namespace Hafizun.Features.Plans.PlanReviewTask.Commands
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
                    OrderIndex = i + 1,
                    Pages = taskPages,
                    Status = PlanItemStatus.Locked,
                    CompletedAt = null
                };

                _context.PlanReviewTasks.Add(reviewTask);
                createdIds.Add(reviewTask.Id);
            }

            await _context.SaveChangesAsync(cancellationToken);
            return createdIds;
        }
    }
}
