using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Hafizun.Features.PlanManagement.Common;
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

            // Pre-compute page-to-surah mapping locally for fast O(1) lookups during task iteration
            var pageToSurahNames = new Dictionary<int, List<string>>();
            foreach (var surah in surahs)
            {
                for (int p = surah.StartPage; p <= surah.EndPage; p++)
                {
                    if (!pageToSurahNames.TryGetValue(p, out var list))
                    {
                        list = new List<string>();
                        pageToSurahNames[p] = list;
                    }
                    if (!list.Contains(surah.NameArabic))
                    {
                        list.Add(surah.NameArabic);
                    }
                }
            }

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
                        if (pageToSurahNames.TryGetValue(pageNumber, out var names) && names.Count > 0)
                        {
                            return names.Select(name => (PageNumber: pageNumber, SurahName: name));
                        }
                        return new[] { (PageNumber: pageNumber, SurahName: string.Empty) };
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
                .Where(t => t.PlanId == request.PlanId && t.Plan.UserId == request.UserId && !t.IsDeleted)
                .OrderBy(t => t.OrderIndex);

            var totalCount = await query.CountAsync(cancellationToken);

            List<Domain.Entities.PlanReviewTask> tasks;

            if (request.PageNumber is null || request.PageSize is null)
            {
                tasks = await query.ToListAsync(cancellationToken);
            }
            else
            {
                var skip = (request.PageNumber.Value - 1) * request.PageSize.Value;
                tasks = await query
                    .Skip(skip)
                    .Take(request.PageSize.Value)
                    .ToListAsync(cancellationToken);
            }

            // Load recitation results for this plan's review tasks, projecting directly with split query
            var recitationResults = await _context.RecitationResults
                .AsNoTracking()
                .AsSplitQuery()
                .Where(r => r.PlanReviewTaskId != null && r.ReviewTask!.PlanId == request.PlanId)
                .Select(r => new
                {
                    r.Id,
                    PlanReviewTaskId = r.PlanReviewTaskId!.Value,
                    r.AccuracyPercentage,
                    r.TotalWords,
                    r.CorrectWords,
                    r.MistakeCount,
                    r.DurationTicks,
                    r.StartedAt,
                    r.CompletedAt,
                    WordResults = r.WordResults.Select(w => new RecitationWordResultDto
                    {
                        GlobalIndex = w.GlobalIndex,
                        PageNumber = w.PageNumber,
                        SurahNumber = w.SurahNumber,
                        AyahNumber = w.AyahNumber,
                        WordNumber = w.WordNumber,
                        ExpectedWord = w.ExpectedWord,
                        SpokenWord = w.SpokenWord,
                        Status = w.Status
                    }).ToList()
                })
                .ToListAsync(cancellationToken);

            var resultMap = recitationResults
                .GroupBy(r => r.PlanReviewTaskId)
                .ToDictionary(
                    g => g.Key,
                    g => g.OrderByDescending(r => r.CompletedAt).First());

            // Load session reports for this plan only if any recitation results exist
            var reports = recitationResults.Count > 0
                ? await _context.Reports
                    .AsNoTracking()
                    .Where(r => r.PlanId == request.PlanId && !(r is GeneralReport))
                    .OrderBy(r => r.CreatedAt)
                    .Select(r => new SessionReportDto
                    {
                        Id = r.Id,
                        Summary = r.Summary,
                        BestPracticeTimeRecommendation = r.BestPracticeTimeRecommendation,
                        FocusAreas = r.FocusAreas,
                        NextSessionAdvice = r.NextSessionAdvice,
                        CreatedAt = r.CreatedAt
                    })
                    .ToListAsync(cancellationToken)
                : new List<SessionReportDto>();

            var items = tasks.Select(t =>
            {
                RecitationResultDto? resultDto = null;
                SessionReportDto? reportDto = null;

                if (resultMap.TryGetValue(t.Id, out var result))
                {
                    if (reports.Count > 0)
                    {
                        reportDto = reports
                            .OrderBy(r => Math.Abs((r.CreatedAt - result.CompletedAt).TotalSeconds))
                            .FirstOrDefault();
                    }

                    resultDto = new RecitationResultDto
                    {
                        Id = result.Id,
                        AccuracyPercentage = result.AccuracyPercentage,
                        TotalWords = result.TotalWords,
                        CorrectWords = result.CorrectWords,
                        MistakeCount = result.MistakeCount,
                        DurationTicks = result.DurationTicks,
                        StartedAt = result.StartedAt,
                        CompletedAt = result.CompletedAt,
                        Report = reportDto,
                        WordResults = result.WordResults.Select(w => new RecitationWordResultDto
                        {
                            GlobalIndex = w.GlobalIndex,
                            PageNumber = w.PageNumber,
                            SurahNumber = w.SurahNumber,
                            AyahNumber = w.AyahNumber,
                            WordNumber = w.WordNumber,
                            ExpectedWord = w.ExpectedWord,
                            SpokenWord = w.SpokenWord,
                            Status = w.Status
                        }).ToList()
                    };
                }

                return new GetPlanReviewTasksResponse
                {
                    TaskId      = t.Id,
                    OrderIndex  = t.OrderIndex,
                    ReviewType  = t.ReviewType,
                    Pages       = BuildPageDetails(t.Pages),
                    Status      = t.Status,
                    AvailableAt = t.AvailableAt,
                    ExpireAt    = t.ExpireAt,
                    CompletedAt = t.CompletedAt,
                    Result      = t.Result,
                    RecitationResult = resultDto,
                    Report      = reportDto
                };
            }).ToList();

            var pageNumber = request.PageNumber ?? 1;
            var pageSize = request.PageSize ?? (totalCount == 0 ? 0 : totalCount);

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

