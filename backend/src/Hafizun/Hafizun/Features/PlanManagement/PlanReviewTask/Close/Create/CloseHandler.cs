using Hafizun.Domain.Enums;
using Hafizun.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.PlanManagement.PlanReviewTask.Close.Create
{
    /// <summary>
    /// Creates exactly 7 NearReview tasks for the given plan, dividing all resolved review pages among them.
    /// Business rule: NearReview task expiration is set to one day after its AvailableAt date.
    /// </summary>
    public class CloseHandler : IRequestHandler<CloseCommand, List<Guid>>
    {
        private readonly AppDbContext _context;

        public CloseHandler(AppDbContext context)
        {
            _context = context;
        }

        public async Task<List<Guid>> Handle(CloseCommand request, CancellationToken cancellationToken)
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

            int taskCount = 7;

            for (int i = 0; i < taskCount; i++)
            {
                var availableAt = creationTime.AddDays(i + 1);

                var reviewTask = new Domain.Entities.PlanReviewTask
                {
                    Id = Guid.NewGuid(),
                    PlanId = request.PlanId,
                    ReviewType = ReviewType.NearReview,
                    OrderIndex = maxOrderIndex + i + 1,
                    Pages = new List<int>(pages),
                    Status = PlanItemStatus.Locked,
                    CompletedAt = null,
                    CreatedAt = creationTime,
                    AvailableAt = availableAt,
                    ExpireAt = availableAt.AddDays(1)
                };

                _context.PlanReviewTasks.Add(reviewTask);
                createdIds.Add(reviewTask.Id);
            }

            await _context.SaveChangesAsync(cancellationToken);

            return createdIds;
        }
    }
}
