using Hafizun.Common.Contracts;
using Hafizun.Domain.Enums;
using Hafizun.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.PlanManagement.PlanMemorizationSession.Edit
{
    public class EditMemorizationSessionsHandler : IRequestHandler<EditMemorizationSessionsCommand, EditMemorizationSessionsResponse>
    {
        private readonly AppDbContext _context;
        private readonly IEgyptDateTimeHelper _egyptDateTime;

        public EditMemorizationSessionsHandler(AppDbContext context, IEgyptDateTimeHelper egyptDateTime)
        {
            _context = context;
            _egyptDateTime = egyptDateTime;
        }

        public async Task<EditMemorizationSessionsResponse> Handle(EditMemorizationSessionsCommand request, CancellationToken cancellationToken)
        {
            var planExists = await _context.Plans
                .AnyAsync(p => p.Id == request.PlanId && p.UserId == request.UserId && !p.IsDeleted, cancellationToken);

            if (!planExists)
            {
                return new EditMemorizationSessionsResponse();
            }

            var now = _egyptDateTime.UtcNow();

            var activeSessions = await _context.PlanMemorizationSessions
                .Where(s => s.PlanId == request.PlanId && !s.IsDeleted)
                .ToListAsync(cancellationToken);

            foreach (var session in activeSessions)
            {
                session.IsDeleted = true;
                session.DeletedAt = now;
            }

            if (request.ResolvedMemorizationPages.Count == 0 || request.PagesPerSession <= 0)
            {
                return new EditMemorizationSessionsResponse
                {
                    DeletedSessionCount = activeSessions.Count
                };
            }

            int maxOrderIndex = await _context.PlanMemorizationSessions
                .Where(s => s.PlanId == request.PlanId)
                .Select(s => (int?)s.OrderIndex)
                .MaxAsync(cancellationToken) ?? 0;

            // Compute scheduling for the first new session using Egypt local date at edit time
            var todayEgypt = _egyptDateTime.NowEgyptDate();
            var firstExpireAt = _egyptDateTime.ComputeExpireAtUtc(todayEgypt, request.MemorizationSessionDays);

            var pages = request.ResolvedMemorizationPages;
            int totalPages = pages.Count;
            int sessionCount = (int)Math.Ceiling((double)totalPages / request.PagesPerSession);
            int remainder = totalPages % request.PagesPerSession;

            var sessions = new List<Domain.Entities.PlanMemorizationSession>();
            int pageIndex = 0;

            for (int i = 0; i < sessionCount; i++)
            {
                int sessionPageCount = (remainder > 0 && i < remainder)
                    ? request.PagesPerSession + 1
                    : request.PagesPerSession;

                sessionPageCount = Math.Min(sessionPageCount, totalPages - pageIndex);

                var sessionPages = pages.Skip(pageIndex).Take(sessionPageCount).ToList();
                pageIndex += sessionPageCount;

                bool isFirst = i == 0;
                var session = new Domain.Entities.PlanMemorizationSession
                {
                    Id = Guid.NewGuid(),
                    PlanId = request.PlanId,
                    OrderIndex = maxOrderIndex + i + 1,
                    Pages = sessionPages,
                    Status = isFirst ? PlanItemStatus.Available : PlanItemStatus.Locked,
                    AvailableAt = isFirst ? now : null,
                    ExpireAt = isFirst ? firstExpireAt : null,
                    CompletedAt = null,
                    IsFirstAttemptWindow = isFirst
                };

                sessions.Add(session);
            }

            _context.PlanMemorizationSessions.AddRange(sessions);

            return new EditMemorizationSessionsResponse
            {
                DeletedSessionCount = activeSessions.Count,
                CreatedSessionCount = sessions.Count,
                CreatedSessionIds = sessions.Select(session => session.Id).ToList()
            };
        }
    }
}