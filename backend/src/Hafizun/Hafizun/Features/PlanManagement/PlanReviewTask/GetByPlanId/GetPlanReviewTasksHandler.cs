using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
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
        : IRequestHandler<GetPlanReviewTasksQuery, PagedResponse<GetPlanReviewTasksResponse>>
    {
        private readonly AppDbContext _context;
        private readonly QuranDbContext _quranContext;

        public GetPlanReviewTasksHandler(AppDbContext context, QuranDbContext quranContext)
        {
            _context = context;
            _quranContext = quranContext;
        }

        public async Task<PagedResponse<GetPlanReviewTasksResponse>> Handle(
            GetPlanReviewTasksQuery request,
            CancellationToken cancellationToken)
        {
            var surahs = await _quranContext.Surahs
                .AsNoTracking()
                .Select(s => new
                {
                    s.StartPage,
                    s.EndPage,
                    s.NameArabic
				})
                .ToListAsync(cancellationToken);

            List<GetPlanReviewTaskPageResponse> BuildPageDetails(IEnumerable<int> pages)
            {
                var pageList = pages.ToList();
                if (!pageList.Any())
                {
                    return new List<GetPlanReviewTaskPageResponse>();
                }

                return pageList
                    .SelectMany(pageNumber =>
                    {
                        var matchingSurahs = surahs
                            .Where(surah => pageNumber >= surah.StartPage && pageNumber <= surah.EndPage)
                            .Select(surah => surah.NameArabic)
                            .Distinct()
                            .ToList();

                        if (!matchingSurahs.Any())
                        {
                            return new[] { (PageNumber: pageNumber, SurahName: string.Empty) };
                        }

                        return matchingSurahs.Select(surahName => (PageNumber: pageNumber, SurahName: surahName));
                    })
                    .GroupBy(p => p.SurahName)
                    .OrderBy(g => g.Min(p => p.PageNumber))
                    .Select(g => new GetPlanReviewTaskPageResponse
                    {
                        SurahName = g.Key,
                        PageNumbers = g.Select(p => p.PageNumber).OrderBy(p => p).ToList()
                    })
                    .ToList();
            }

            var query = _context.PlanReviewTasks
                .AsNoTracking()
                .Where(t => t.PlanId == request.PlanId && 
                       t.Plan.UserId == request.UserId && 
                       !t.IsDeleted 
                       && DateTime.Now <= t.ExpireAt)
                .OrderBy(t => t.OrderIndex);

            var totalCount = await query.CountAsync(cancellationToken);

            if (request.PageNumber is null || request.PageSize is null)
            {
                var allTasks = await query.ToListAsync(cancellationToken);
                var allItems = allTasks.Select(t => new GetPlanReviewTasksResponse
                {
                    TaskId      = t.Id,
                    OrderIndex  = t.OrderIndex,
                    ReviewType  = t.ReviewType,
                    Pages       = BuildPageDetails(t.Pages),
                    Status      = t.Status,
                    AvailableAt = t.AvailableAt,
                    ExpireAt    = t.ExpireAt,
                    CompletedAt = t.CompletedAt,
                    Result      = t.Result
                }).ToList();

                return new PagedResponse<GetPlanReviewTasksResponse>
                {
                    Items = allItems,
                    PageNumber = 1,
                    PageSize = totalCount == 0 ? 0 : totalCount,
                    TotalCount = totalCount,
                    TotalPages = totalCount == 0 ? 0 : 1
                };
            }

            var pageNumber = request.PageNumber.Value;
            var pageSize = request.PageSize.Value;
            var skip = (pageNumber - 1) * pageSize;

            var pagedTasks = await query
                .Skip(skip)
                .Take(pageSize)
                .ToListAsync(cancellationToken);

            var items = pagedTasks.Select(t => new GetPlanReviewTasksResponse
            {
                TaskId      = t.Id,
                OrderIndex  = t.OrderIndex,
                ReviewType  = t.ReviewType,
                Pages       = BuildPageDetails(t.Pages),
                Status      = t.Status,
                AvailableAt = t.AvailableAt,
                ExpireAt    = t.ExpireAt,
                CompletedAt = t.CompletedAt,
                Result      = t.Result
            }).ToList();

            return new PagedResponse<GetPlanReviewTasksResponse>
            {
                Items = items,
                PageNumber = pageNumber,
                PageSize = pageSize,
                TotalCount = totalCount,
                TotalPages = pageSize <= 0 ? 0 : (int)Math.Ceiling(totalCount / (double)pageSize)
            };
        }
    }
}
