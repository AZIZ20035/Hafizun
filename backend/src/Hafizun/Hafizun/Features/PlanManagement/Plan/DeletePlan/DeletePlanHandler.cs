using Hafizun.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;
using System;
using System.Threading;
using System.Threading.Tasks;
using PlanEntity = Hafizun.Domain.Entities.Plan;

namespace Hafizun.Features.PlanManagement.Plan.DeletePlan
{
    public class DeletePlanHandler : IRequestHandler<DeletePlanCommand, bool>
    {
        private readonly AppDbContext _context;

        public DeletePlanHandler(AppDbContext context)
        {
            _context = context;
        }

        public async Task<bool> Handle(DeletePlanCommand request, CancellationToken cancellationToken)
        {
            var plan = await _context.Plans
                .FirstOrDefaultAsync(p => p.Id == request.PlanId && p.UserId == request.UserId && !p.IsDeleted, cancellationToken);

            if (plan == null)
            {
                return false;
            }

            plan.IsDeleted = true;
            plan.DeletedAt = DateTime.UtcNow;

            return true;
        }
    }
}
