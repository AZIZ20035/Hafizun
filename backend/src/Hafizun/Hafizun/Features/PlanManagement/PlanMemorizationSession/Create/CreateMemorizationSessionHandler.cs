using Hafizun.Common.Services;
using Hafizun.Domain.Enums;
using Hafizun.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.PlanManagement.PlanMemorizationSession.Create
{
    /// <summary>
    /// Distributes the resolved memorization pages into fixed-size sessions and persists them.
    /// Business rule: pages are chunked into groups of PagesPerSession.
    /// Any remainder pages are distributed to the earliest sessions (one extra page each).
    ///
    /// Scheduling rule: only the FIRST session is set to Available with AvailableAt = UtcNow
    /// and ExpireAt = next selected memorization day strictly after today's Egypt local date.
    /// All other sessions remain Locked with null AvailableAt / ExpireAt.
    /// </summary>
    public class CreateMemorizationSessionHandler : IRequestHandler<CreateMemorizationSessionCommand, List<Guid>>
    {
        private readonly AppDbContext _context;

        public CreateMemorizationSessionHandler(AppDbContext context)
        {
            _context = context;
        }

        public async Task<List<Guid>> Handle(CreateMemorizationSessionCommand request, CancellationToken cancellationToken)
        {
            var sessions = new List<Domain.Entities.PlanMemorizationSession>();
            var pages = request.ResolvedMemorizationPages;
            var pagesPerSession = request.PagesPerSession;

            if (pages.Count == 0 || pagesPerSession <= 0)
                return new List<Guid>();

            // Find the maximum OrderIndex for the given PlanId to increment sequentially
            int maxOrderIndex = await _context.PlanMemorizationSessions
                .Where(s => s.PlanId == request.PlanId)
                .Select(s => (int?)s.OrderIndex)
                .MaxAsync(cancellationToken) ?? 0;

            // Compute AvailableAt and ExpireAt for the first session using Egypt-local scheduling
            var nowUtc = EgyptDateTimeHelper.UtcNow();
            var todayEgypt = EgyptDateTimeHelper.NowEgyptDate();
            var firstExpireAt = EgyptDateTimeHelper.ComputeExpireAtUtc(todayEgypt, request.MemorizationSessionDays);

            // Distribute pages into sessions
            // Remainder pages are added to the first `remainder` sessions (one extra each)
            int totalPages = pages.Count;
            int sessionCount = (int)Math.Ceiling((double)totalPages / pagesPerSession);
            int remainder = totalPages % pagesPerSession;

            int pageIndex = 0;
            for (int i = 0; i < sessionCount; i++)
            {
                // Sessions at index < remainder get one extra page
                int sessionPageCount = (remainder > 0 && i < remainder)
                    ? pagesPerSession + 1
                    : pagesPerSession;

                // Clamp to remaining available pages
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
                    AvailableAt = isFirst ? nowUtc : null,
                    ExpireAt = isFirst ? firstExpireAt : null,
                    CompletedAt = null
                };

                sessions.Add(session);
            }

            _context.PlanMemorizationSessions.AddRange(sessions);

            return sessions.Select(s => s.Id).ToList();
        }
    }
}
