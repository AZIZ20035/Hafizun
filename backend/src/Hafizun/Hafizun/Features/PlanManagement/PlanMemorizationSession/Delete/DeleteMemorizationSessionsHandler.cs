using Hafizun.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;
using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;

namespace Hafizun.Features.PlanManagement.PlanMemorizationSession.Delete
{
    public class DeleteMemorizationSessionsHandler : IRequestHandler<DeleteMemorizationSessionsCommand, int>
    {
        private readonly AppDbContext _context;

        public DeleteMemorizationSessionsHandler(AppDbContext context)
        {
            _context = context;
        }

        public async Task<int> Handle(DeleteMemorizationSessionsCommand request, CancellationToken cancellationToken)
        {
            // Verify plan ownership and existence first
            var planExists = await _context.Plans
                .AnyAsync(p => p.Id == request.PlanId && p.UserId == request.UserId && !p.IsDeleted, cancellationToken);

            if (!planExists)
            {
                return 0;
            }

            var sessions = await _context.PlanMemorizationSessions
                .Where(s => s.PlanId == request.PlanId && !s.IsDeleted)
                .ToListAsync(cancellationToken);

            if (sessions.Count == 0)
            {
                return 0;
            }

            var now = DateTime.UtcNow;
            foreach (var session in sessions)
            {
                session.IsDeleted = true;
                session.DeletedAt = now;
            }

            return sessions.Count;
        }
    }
}
