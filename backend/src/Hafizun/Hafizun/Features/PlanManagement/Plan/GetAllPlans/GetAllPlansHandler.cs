using Hafizun.Domain.Enums;
using Hafizun.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;

namespace Hafizun.Features.PlanManagement.Plan.GetAllPlans
{
    /// <summary>
    /// Handles <see cref="GetAllPlansQuery"/>.
    /// Queries <see cref="AppDbContext"/> with a single projection query
    /// to return plan summaries, and applies filtering, sorting, and pagination
    /// to compute dynamic properties (like remaining weeks) as a single source of truth.
    /// </summary>
    public class GetAllPlansHandler : IRequestHandler<GetAllPlansQuery, GetAllPlansPagedResponse>
    {
        private readonly AppDbContext _context;

        public GetAllPlansHandler(AppDbContext context)
        {
            _context = context;
        }

        public async Task<GetAllPlansPagedResponse> Handle(
            GetAllPlansQuery request,
            CancellationToken cancellationToken)
        {
            // 1. Fetch raw projected query from DB for the user
            var rawPlans = await _context.Plans
                .AsNoTracking()
                .Where(p => p.UserId == request.UserId && !p.IsDeleted)
                .Select(p => new
                {
                    PlanId = p.Id,
                    PlanName = p.PlanName,
                    Status = p.Status,
                    StartDate = p.CreatedAt,
                    MemorizationSessionDays = p.MemorizationSessionDays,
                    MemorizedPagesCount = p.MemorizationPageNumbers.Count,

                    MemorizationSessionCount = p.MemorizationSessions.Count(s => !s.IsDeleted),
                    CompletedMemorizationSessionCount = p.MemorizationSessions
                        .Count(s => s.Status == PlanItemStatus.Completed && !s.IsDeleted),

                    ReviewTaskCount = p.ReviewTasks.Count(t => !t.IsDeleted),
                    CompletedReviewTaskCount = p.ReviewTasks
                        .Count(t => t.Status == PlanItemStatus.Completed && !t.IsDeleted)
                })
                .ToListAsync(cancellationToken);

            // 2. Map and compute RemainingWeeks in memory
            var mappedPlans = rawPlans.Select(p =>
            {
                int remainingWeeks = 0;
                int remainingSessions = Math.Max(0, p.MemorizationSessionCount - p.CompletedMemorizationSessionCount);
                int sessionsPerWeek = p.MemorizationSessionDays != null ? p.MemorizationSessionDays.Count : 0;

                if (sessionsPerWeek > 0)
                {
                    remainingWeeks = (int)Math.Ceiling((double)remainingSessions / sessionsPerWeek);
                }
                else if (p.ReviewTaskCount > 0)
                {
                    int remainingReviews = Math.Max(0, p.ReviewTaskCount - p.CompletedReviewTaskCount);
                    remainingWeeks = (int)Math.Ceiling((double)remainingReviews / 3.0);
                }

                return new GetAllPlansResponse
                {
                    PlanId = p.PlanId,
                    PlanName = p.PlanName,
                    Status = p.Status,
                    StartDate = p.StartDate,
                    MemorizationSessionDays = p.MemorizationSessionDays ?? new(),
                    MemorizedPagesCount = p.MemorizedPagesCount,
                    MemorizationSessionCount = p.MemorizationSessionCount,
                    CompletedMemorizationSessionCount = p.CompletedMemorizationSessionCount,
                    ReviewTaskCount = p.ReviewTaskCount,
                    CompletedReviewTaskCount = p.CompletedReviewTaskCount,
                    RemainingWeeks = remainingWeeks
                };
            }).ToList();

            // 3. Apply Search (Filter by plan name)
            if (!string.IsNullOrWhiteSpace(request.Search))
            {
                var searchTerm = request.Search.Trim().ToLower();
                mappedPlans = mappedPlans
                    .Where(p => p.PlanName.ToLower().Contains(searchTerm))
                    .ToList();
            }

            // 4. Apply Status Filter
            if (request.Status.HasValue)
            {
                mappedPlans = mappedPlans
                    .Where(p => p.Status == request.Status.Value)
                    .ToList();
            }

            // 5. Apply RemainingWeeksFilter
            if (!string.IsNullOrWhiteSpace(request.RemainingWeeksFilter))
            {
                var weeksFilter = request.RemainingWeeksFilter.Trim().ToLower();
                if (weeksFilter == "lessthan4")
                {
                    mappedPlans = mappedPlans.Where(p => p.RemainingWeeks < 4).ToList();
                }
                else if (weeksFilter == "4to8")
                {
                    mappedPlans = mappedPlans.Where(p => p.RemainingWeeks >= 4 && p.RemainingWeeks <= 8).ToList();
                }
                else if (weeksFilter == "morethan8")
                {
                    mappedPlans = mappedPlans.Where(p => p.RemainingWeeks > 8).ToList();
                }
            }

            // 6. Apply Sorting
            bool isDescending = string.Equals(request.SortDirection, "desc", StringComparison.OrdinalIgnoreCase);
            
            if (string.Equals(request.SortBy, "remainingweeks", StringComparison.OrdinalIgnoreCase))
            {
                mappedPlans = isDescending
                    ? mappedPlans.OrderByDescending(p => p.RemainingWeeks).ThenByDescending(p => p.StartDate).ToList()
                    : mappedPlans.OrderBy(p => p.RemainingWeeks).ThenByDescending(p => p.StartDate).ToList();
            }
            else // Default sorting: by Date (StartDate)
            {
                mappedPlans = isDescending
                    ? mappedPlans.OrderByDescending(p => p.StartDate).ToList()
                    : mappedPlans.OrderBy(p => p.StartDate).ToList();
            }

            // 7. Pagination
            int totalCount = mappedPlans.Count;
            int page = request.Page < 1 ? 1 : request.Page;
            int pageSize = request.PageSize < 1 ? 9 : request.PageSize;
            
            var paginatedItems = mappedPlans
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .ToList();

            int totalPages = (int)Math.Ceiling((double)totalCount / pageSize);

            return new GetAllPlansPagedResponse
            {
                Items = paginatedItems,
                TotalCount = totalCount,
                Page = page,
                PageSize = pageSize,
                TotalPages = totalPages
            };
        }
    }
}
