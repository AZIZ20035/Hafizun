using Hafizun.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.PlanManagement.PlanReviewTask.GetByPlanId
{
    /// <summary>
    /// Handles <see cref="GetPlanReviewTasksQuery"/>.
    /// Loads review tasks for the given plan ordered by <c>OrderIndex</c>.
    /// Ownership is enforced upstream by <c>GetPlanDetailsOrchestrator</c>.
    /// </summary>
    public class GetPlanReviewTasksHandler
        : IRequestHandler<GetPlanReviewTasksQuery, List<GetPlanReviewTasksResponse>>
    {
        private readonly AppDbContext _context;

        public GetPlanReviewTasksHandler(AppDbContext context)
        {
            _context = context;
        }

        public async Task<List<GetPlanReviewTasksResponse>> Handle(
            GetPlanReviewTasksQuery request,
            CancellationToken cancellationToken)
        {
            return await _context.PlanReviewTasks
                .AsNoTracking()
                .Where(t => t.PlanId == request.PlanId && !t.IsDeleted)
                .OrderBy(t => t.OrderIndex)
                .Select(t => new GetPlanReviewTasksResponse
                {
                    TaskId      = t.Id,
                    OrderIndex  = t.OrderIndex,
                    ReviewType  = t.ReviewType,
                    Pages       = t.Pages,
                    Status      = t.Status,
                    AvailableAt = t.AvailableAt,
                    ExpireAt    = t.ExpireAt,
                    CompletedAt = t.CompletedAt,
                    Result      = t.Result
                })
                .ToListAsync(cancellationToken);
        }
    }
}
