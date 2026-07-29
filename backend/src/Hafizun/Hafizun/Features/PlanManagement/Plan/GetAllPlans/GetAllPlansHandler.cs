using Hafizun.Domain.Enums;
using Hafizun.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.PlanManagement.Plan.GetAllPlans
{
    /// <summary>
    /// Handles <see cref="GetAllPlansQuery"/>.
    /// Queries <see cref="AppDbContext"/> with a single projection query
    /// to return plan summaries with aggregated session and review-task counts.
    /// Uses AsNoTracking for read-only performance.
    /// </summary>
    public class GetAllPlansHandler : IRequestHandler<GetAllPlansQuery, List<GetAllPlansResponse>>
    {
        private readonly AppDbContext _context;

        public GetAllPlansHandler(AppDbContext context)
        {
            _context = context;
        }

        public async Task<List<GetAllPlansResponse>> Handle(
            GetAllPlansQuery request,
            CancellationToken cancellationToken)
        {
            return await _context.Plans
                .AsNoTracking()
                .Where(p => p.UserId == request.UserId)
                .OrderByDescending(p => p.CreatedAt)
                .Select(p => new GetAllPlansResponse
                {
                    PlanId = p.Id,
                    PlanName = p.PlanName,
                    Status = p.Status,
                    StartDate = p.CreatedAt,
                    MemorizationSessionDays = p.MemorizationSessionDays,
                    MemorizedPagesCount = p.MemorizationPageNumbers.Count,

                    MemorizationSessionCount = p.MemorizationSessions.Count,
                    CompletedMemorizationSessionCount = p.MemorizationSessions
                        .Count(s => s.Status == PlanItemStatus.Completed),

                    ReviewTaskCount = p.ReviewTasks.Count,
                    CompletedReviewTaskCount = p.ReviewTasks
                        .Count(t => t.Status == PlanItemStatus.Completed)
                })
                .ToListAsync(cancellationToken);
        }
    }
}
