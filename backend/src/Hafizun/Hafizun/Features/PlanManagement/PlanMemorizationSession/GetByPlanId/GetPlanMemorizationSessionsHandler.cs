using Hafizun.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.PlanManagement.PlanMemorizationSession.GetByPlanId
{
    /// <summary>
    /// Handles <see cref="GetPlanMemorizationSessionsQuery"/>.
    /// Loads memorization sessions for the given plan ordered by <c>OrderIndex</c>.
    /// Ownership is enforced upstream by <c>GetPlanDetailsOrchestrator</c>.
    /// </summary>
    public class GetPlanMemorizationSessionsHandler
        : IRequestHandler<GetPlanMemorizationSessionsQuery, List<GetPlanMemorizationSessionsResponse>>
    {
        private readonly AppDbContext _context;

        public GetPlanMemorizationSessionsHandler(AppDbContext context)
        {
            _context = context;
        }

        public async Task<List<GetPlanMemorizationSessionsResponse>> Handle(
            GetPlanMemorizationSessionsQuery request,
            CancellationToken cancellationToken)
        {
            return await _context.PlanMemorizationSessions
                .AsNoTracking()
                .Where(s => s.PlanId == request.PlanId && !s.IsDeleted)
                .OrderBy(s => s.OrderIndex)
                .Select(s => new GetPlanMemorizationSessionsResponse
                {
                    SessionId            = s.Id,
                    OrderIndex           = s.OrderIndex,
                    Pages                = s.Pages,
                    Status               = s.Status,
                    AvailableAt          = s.AvailableAt,
                    ExpireAt             = s.ExpireAt,
                    IsFirstAttemptWindow = s.IsFirstAttemptWindow,
                    CompletedAt          = s.CompletedAt
                })
                .ToListAsync(cancellationToken);
        }
    }
}
