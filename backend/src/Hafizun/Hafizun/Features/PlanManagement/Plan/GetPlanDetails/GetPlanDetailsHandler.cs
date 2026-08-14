using Hafizun.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.PlanManagement.Plan.GetPlanDetails
{
    /// <summary>
    /// Handles <see cref="GetPlanDetailsQuery"/>.
    /// Loads the basic Plan record and enforces ownership:
    /// returns <c>null</c> when the plan does not exist or does not belong to the requesting user.
    /// Session and review-task loading is delegated to the orchestrator.
    /// </summary>
    public class GetPlanDetailsHandler : IRequestHandler<GetPlanDetailsQuery, GetPlanDetailsBasicResult?>
    {
        private readonly AppDbContext _context;

        public GetPlanDetailsHandler(AppDbContext context)
        {
            _context = context;
        }

        public async Task<GetPlanDetailsBasicResult?> Handle(
            GetPlanDetailsQuery request,
            CancellationToken cancellationToken)
        {
            return await _context.Plans
                .AsNoTracking()
                .Where(p => p.Id == request.PlanId && p.UserId == request.UserId && !p.IsDeleted)
                .Select(p => new GetPlanDetailsBasicResult
                {
                    PlanId                    = p.Id,
                    PlanName                  = p.PlanName,
                    Status                    = p.Status,
                    ConsecutiveAbsenceBalance = p.ConsecutiveAbsenceBalance,
                    CreatedAt                 = p.CreatedAt,
                    NextGenerationDate        = p.NextGenerationDate,
                    UpdatedAt                 = p.UpdatedAt,
                    MemorizationSessionDays   = p.MemorizationSessionDays,
                    PagesCountPerSession      = p.PagesCountPerSession,
                    MemorizationPageNumbers   = p.MemorizationPageNumbers,
                    ReviewPageNumbers         = p.ReviewPageNumbers
                })
                .FirstOrDefaultAsync(cancellationToken);
        }
    }
}
