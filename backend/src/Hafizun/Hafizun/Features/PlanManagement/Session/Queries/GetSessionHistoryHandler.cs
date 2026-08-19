using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Enums;
using Hafizun.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.PlanManagement.Session.Queries
{
    public class GetSessionHistoryHandler 
        : IRequestHandler<GetSessionHistoryQuery, RequestResult<PagedResponse<SessionHistoryDto>>>
    {
        private readonly ICurrentUser _currentUser;
        private readonly AppDbContext _appContext;
        private readonly QuranDbContext _quranContext;
        private readonly MutashabihatDbContext _mutashabihatContext;

        public GetSessionHistoryHandler(
            ICurrentUser currentUser,
            AppDbContext appContext,
            QuranDbContext quranContext,
            MutashabihatDbContext mutashabihatContext)
        {
            _currentUser = currentUser;
            _appContext = appContext;
            _quranContext = quranContext;
            _mutashabihatContext = mutashabihatContext;
        }

        public async Task<RequestResult<PagedResponse<SessionHistoryDto>>> Handle(
            GetSessionHistoryQuery request, 
            CancellationToken cancellationToken)
        {
            // 1. Get current authenticated user
            var userId = _currentUser.UserId;
            if (string.IsNullOrEmpty(userId))
            {
                return RequestResult<PagedResponse<SessionHistoryDto>>.Failure(
                    default,
                    "المستخدم غير مسجل الدخول.",
                    ErrorCode.Unauthorized);
            }

            // 2. Validate plan ownership
            var ownsPlan = await _appContext.Plans
                .AsNoTracking()
                .AnyAsync(p => p.Id == request.PlanId && p.UserId == userId, cancellationToken);
            if (!ownsPlan)
            {
                return RequestResult<PagedResponse<SessionHistoryDto>>.Failure(
                    default,
                    "الخطة غير موجودة أو لا تملك صلاحية الوصول إليها.",
                    ErrorCode.NotFound);
            }

            // 3. Build query for RecitationResults
            var query = _appContext.RecitationResults
                .AsNoTracking()
                .Where(r => r.UserId == userId &&
                            ((r.PlanMemorizationSessionId != null && r.MemorizationSession!.PlanId == request.PlanId) ||
                             (r.PlanReviewTaskId != null && r.ReviewTask!.PlanId == request.PlanId)));

            // 4. Apply Date Filter
            if (request.DateFilter == DateFilter.ThisWeek)
            {
                var today = DateTime.UtcNow.Date;
                int daysSinceSaturday = ((int)today.DayOfWeek - (int)DayOfWeek.Saturday + 7) % 7;
                var startOfWeek = today.AddDays(-daysSinceSaturday);
                query = query.Where(r => r.CompletedAt >= startOfWeek);
            }
            else if (request.DateFilter == DateFilter.ThisMonth)
            {
                var today = DateTime.UtcNow.Date;
                var startOfMonth = new DateTime(today.Year, today.Month, 1, 0, 0, 0, DateTimeKind.Utc);
                query = query.Where(r => r.CompletedAt >= startOfMonth);
            }

            // 5. Get Total Count
            var totalCount = await query.CountAsync(cancellationToken);

            // 6. Paginate and fetch raw recitation results
            var page = request.PageNumber < 1 ? 1 : request.PageNumber;
            var pageSize = request.PageSize < 1 ? 10 : request.PageSize;
            var skip = (page - 1) * pageSize;

            var pagedResults = await query
                .OrderByDescending(r => r.CompletedAt)
                .Skip(skip)
                .Take(pageSize)
                .Select(r => new
                {
                    r.Id,
                    r.PlanReviewTaskId,
                    r.PlanMemorizationSessionId,
                    r.CompletedAt,
                    r.AccuracyPercentage,
                    r.DurationTicks,
                    MemPages = r.PlanMemorizationSessionId != null ? r.MemorizationSession!.Pages : null,
                    RevPages = r.PlanReviewTaskId != null ? r.ReviewTask!.Pages : null,
                    Type = r.PlanMemorizationSessionId != null ? "Memorization" : "Review"
				})
                .ToListAsync(cancellationToken);

            if (!pagedResults.Any())
            {
                return RequestResult<PagedResponse<SessionHistoryDto>>.Success(
                    new PagedResponse<SessionHistoryDto>
                    {
                        Items = new List<SessionHistoryDto>(),
                        PageNumber = page,
                        PageSize = pageSize,
                        TotalCount = totalCount,
                        TotalPages = 0
                    },
                    "تم جلب سجل الجلسات بنجاح.");
            }

            // 7. Resolve Quran Pages & Surahs metadata in memory
            var allPageNumbers = pagedResults
                .SelectMany(r => r.MemPages ?? r.RevPages ?? new List<int>())
                .Distinct()
                .ToList();

            var quranPages = await _mutashabihatContext.QuranPages
                .AsNoTracking()
                .Where(qp => allPageNumbers.Contains(qp.PageNumber))
                .ToListAsync(cancellationToken);

            var surahIds = quranPages.Select(qp => qp.StartSurah)
                .Union(quranPages.Select(qp => qp.EndSurah))
                .Distinct()
                .ToList();

            var surahList = await _quranContext.Surahs
                .AsNoTracking()
                .Where(s => surahIds.Contains(s.Id))
                .Select(s => new { s.Id, s.NameArabic, s.VersesCount })
                .ToListAsync(cancellationToken);

            var surahDict = surahList.ToDictionary(s => s.Id, s => s);

            // 8. Map to SessionHistoryDto
            var items = new List<SessionHistoryDto>();
            foreach (var result in pagedResults)
            {
                var resultPages = (result.MemPages ?? result.RevPages ?? new List<int>())
                    .OrderBy(p => p)
                    .ToList();

                var ranges = new List<(int SurahId, int StartAyah, int EndAyah)>();
                foreach (var pageNumber in resultPages)
                {
                    var qp = quranPages.FirstOrDefault(x => x.PageNumber == pageNumber);
                    if (qp == null) continue;

                    if (qp.StartSurah == qp.EndSurah)
                    {
                        ranges.Add((qp.StartSurah, qp.StartAyah, qp.EndAyah));
                    }
                    else
                    {
                        // Start Surah: from StartAyah to last ayah of this surah
                        surahDict.TryGetValue(qp.StartSurah, out var s1);
						int startSurahMax = s1?.VersesCount ?? qp.EndAyah;
						ranges.Add((qp.StartSurah, qp.StartAyah, startSurahMax));

                        // End Surah: from 1 to EndAyah
                        ranges.Add((qp.EndSurah, 1, qp.EndAyah));
                    }
                }

                var grouped = ranges
                    .GroupBy(rg => rg.SurahId)
                    .OrderBy(g => g.Key)
                    .Select(g =>
                    {
                        var surahId = g.Key;
                        var name = surahDict.TryGetValue(surahId, out var s) ? s.NameArabic : $"سورة {surahId}";
                        var minAyah = g.Min(rg => rg.StartAyah);
                        var maxAyah = g.Max(rg => rg.EndAyah);
                        return minAyah == maxAyah
                            ? $"{name}: {minAyah}"
                            : $"{name}: {minAyah}-{maxAyah}";
                    })
                    .ToList();

                var surahAyahsText = string.Join(" ، ", grouped);

                items.Add(new SessionHistoryDto
                {
                    Id = result.PlanReviewTaskId ?? result.PlanMemorizationSessionId ?? result.Id,
                    CompletedAt = result.CompletedAt,
                    SurahAyahs = surahAyahsText,
                    AccuracyPercentage = result.AccuracyPercentage,
                    DurationTicks = result.DurationTicks,
                    Type = result.Type

                });
            }

            var totalPages = (int)Math.Ceiling(totalCount / (double)pageSize);

            var pagedResponse = new PagedResponse<SessionHistoryDto>
            {
                Items = items,
                PageNumber = page,
                PageSize = pageSize,
                TotalCount = totalCount,
                TotalPages = totalPages
            };

            return RequestResult<PagedResponse<SessionHistoryDto>>.Success(pagedResponse, "تم جلب سجل الجلسات بنجاح.");
        }
    }
}
