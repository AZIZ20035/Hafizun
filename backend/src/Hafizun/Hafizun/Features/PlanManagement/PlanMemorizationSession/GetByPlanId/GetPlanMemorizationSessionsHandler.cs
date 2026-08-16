using Hafizun.Domain.Entities;
using Hafizun.Features.PlanManagement.Common;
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
            var sessions = await _context.PlanMemorizationSessions
                .AsNoTracking()
                .Where(s => s.PlanId == request.PlanId && !s.IsDeleted)
                .OrderBy(s => s.OrderIndex)
                .ToListAsync(cancellationToken);

            if (!sessions.Any())
                return new List<GetPlanMemorizationSessionsResponse>();

            // Load recitation results for this plan's memorization sessions, projecting directly with split query
            var recitationResults = await _context.RecitationResults
                .AsNoTracking()
                .AsSplitQuery()
                .Where(r => r.PlanMemorizationSessionId != null && r.MemorizationSession!.PlanId == request.PlanId)
                .Select(r => new
                {
                    r.Id,
                    PlanMemorizationSessionId = r.PlanMemorizationSessionId!.Value,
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

            // Group by session and pick the most recent result
            var resultMap = recitationResults
                .GroupBy(r => r.PlanMemorizationSessionId)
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

            return sessions.Select(s =>
            {
                RecitationResultDto? resultDto = null;
                SessionReportDto? reportDto = null;

                if (resultMap.TryGetValue(s.Id, out var result))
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

                return new GetPlanMemorizationSessionsResponse
                {
                    SessionId            = s.Id,
                    OrderIndex           = s.OrderIndex,
                    Pages                = s.Pages,
                    Status               = s.Status,
                    AvailableAt          = s.AvailableAt,
                    ExpireAt             = s.ExpireAt,
                    IsFirstAttemptWindow = s.IsFirstAttemptWindow,
                    CompletedAt          = s.CompletedAt,
                    RecitationResult     = resultDto,
                    Report               = reportDto
                };
            }).ToList();
        }
    }
}

