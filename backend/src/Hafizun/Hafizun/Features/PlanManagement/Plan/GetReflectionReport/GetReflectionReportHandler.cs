using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;

namespace Hafizun.Features.PlanManagement.Plan.GetReflectionReport
{
    public class GetReflectionReportHandler
        : IRequestHandler<GetReflectionReportQuery, RequestResult<ReflectionReportResponse>>
    {
        private readonly AppDbContext _context;

        public GetReflectionReportHandler(AppDbContext context)
        {
            _context = context;
        }

        public async Task<RequestResult<ReflectionReportResponse>> Handle(
            GetReflectionReportQuery request,
            CancellationToken cancellationToken)
        {
            var planExists = await _context.Plans
                .AnyAsync(p => p.Id == request.PlanId && p.UserId == request.UserId && !p.IsDeleted, cancellationToken);

            if (!planExists)
            {
                return RequestResult<ReflectionReportResponse>.Failure(
                    null!,
                    "الخطة غير موجودة أو لا تنتمي للمستخدم الحالي.",
                    ErrorCode.NotFound);
            }

			var reports =
            await _context.Reports
                .AsNoTracking()
                .Where(r => r.PlanId == request.PlanId)
                .OrderByDescending(r => r.CreatedAt)
                .Select(r => new ReportDto
                {
                    Id = r.Id,
                    Summary = r.Summary,
                    BestPracticeTimeRecommendation = r.BestPracticeTimeRecommendation,
                    FocusAreas = r.FocusAreas,
                    NextSessionAdvice = r.NextSessionAdvice,
                    CreatedAt = r.CreatedAt
                })
                .Take(2)
                .ToListAsync(cancellationToken);

            var currentReport = reports.Count > 0 ? reports[0] : null;
            var previousReport = reports.Count > 1 ? reports[1] : null;

            var sessionAccuraciesDb = await _context.RecitationResults
                .AsNoTracking()
                .Where(r => r.UserId == request.UserId &&
                            r.PlanReviewTaskId == null &&
                            r.MemorizationSession != null &&
                            r.MemorizationSession.PlanId == request.PlanId)
                .OrderByDescending(r => r.CompletedAt)
                .Take(7)
                .Select(r => new SessionAccuracyDto
                {
                    Date = r.CompletedAt,
                    Accuracy = (decimal)r.AccuracyPercentage
                })
                .ToListAsync(cancellationToken);

            var sessionAccuracies = sessionAccuraciesDb
                .OrderBy(s => s.Date)
                .ToList();

            var revisionAccuraciesDb = await _context.RecitationResults
                .AsNoTracking()
                .Where(r => r.UserId == request.UserId &&
                            r.PlanMemorizationSessionId == null &&
                            r.ReviewTask != null &&
                            r.ReviewTask.PlanId == request.PlanId)
                .OrderByDescending(r => r.CompletedAt)
                .Take(7)
                .Select(r => new SessionAccuracyDto
                {
                    Date = r.CompletedAt,
                    Accuracy = (decimal)r.AccuracyPercentage
                })
                .ToListAsync(cancellationToken);

            var revisionAccuracies = revisionAccuraciesDb
                .OrderBy(s => s.Date)
                .ToList();

            var response = new ReflectionReportResponse
            {
                CurrentReport = currentReport,
                PreviousReport = previousReport,
                SessionAccuracies = sessionAccuracies,
                RevisionAccuracies = revisionAccuracies
            };

            return RequestResult<ReflectionReportResponse>.Success(response, "تم جلب تقرير الانعكاس بنجاح.");
        }
    }
}
