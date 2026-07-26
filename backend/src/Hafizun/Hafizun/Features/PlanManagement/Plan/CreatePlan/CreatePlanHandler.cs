using Hafizun.Domain.Entities;
using Hafizun.Domain.Enums;
using Hafizun.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.PlanManagement.Plan.CreatePlan
{
    /// <summary>
    /// Handles plan creation.
    ///
    /// Responsibilities:
    /// 1. Resolve memorization Surah IDs → page numbers (using Quran metadata)
    /// 2. Resolve memorization Juz numbers → page numbers (using Quran metadata)
    /// 3. Expand memorization page ranges into page numbers
    /// 4. Merge, de-duplicate, and sort the final memorization page list
    /// 5. Repeat steps 1–4 for the review inputs
    /// 6. Persist the Plan entity with all resolved page data
    /// 7. Return the resolved pages to the orchestrator for downstream commands
    /// </summary>
    public class CreatePlanHandler : IRequestHandler<CreatePlanCommand, CreatePlanResult>
    {
        private readonly AppDbContext _context;
        private readonly QuranDbContext _quranContext;

        public CreatePlanHandler(AppDbContext context, QuranDbContext quranContext)
        {
            _context = context;
            _quranContext = quranContext;
        }

        public async Task<CreatePlanResult> Handle(CreatePlanCommand request, CancellationToken cancellationToken)
        {
            // ─── Resolve memorization pages ───────────────────────────────────────────
            var memorizationPages = await ResolvePages(
                request.MemorizationSurahIds,
                request.MemorizationJuzNumbers,
                request.MemorizationPageRanges,
                cancellationToken);

            // ─── Resolve review pages ─────────────────────────────────────────────────
            var reviewPages = await ResolvePages(
                request.ReviewSurahIds,
                request.ReviewJuzNumbers,
                request.ReviewPageRanges,
                cancellationToken);

            // ─── Persist the Plan ─────────────────────────────────────────────────────
            var createdAt = DateTime.UtcNow;
            var plan = new Hafizun.Domain.Entities.Plan
            {
                Id = Guid.NewGuid(),
                UserId = request.UserId,
                PlanName = request.PlanName,
                MemorizationSessionDays = request.MemorizationSessionDays,
                PagesCountPerSession = request.PagesCountPerSession,

                // Store original input IDs alongside resolved pages
                MemorizationSurahIds = request.MemorizationSurahIds,
                MemorizationJuzNumbers = request.MemorizationJuzNumbers,
                MemorizationPageNumbers = memorizationPages,

                ReviewSurahIds = request.ReviewSurahIds,
                ReviewJuzNumbers = request.ReviewJuzNumbers,
                ReviewPageNumbers = reviewPages,

                Status = PlanStatus.Active,
                CreatedAt = createdAt,
                NextGenerationDate = createdAt.AddDays(7),
                UpdatedAt = createdAt
            };

            _context.Plans.Add(plan);
            await _context.SaveChangesAsync(cancellationToken);

            return new CreatePlanResult
            {
                PlanId = plan.Id,
                ResolvedMemorizationPages = memorizationPages,
                ResolvedReviewPages = reviewPages,
                PagesPerSession = request.PagesCountPerSession,
                MemorizationSessionDays = request.MemorizationSessionDays
            };
        }



        // Converts Surah IDs, Juz numbers, and page ranges into a sorted, distinct using Quran metadat
        private async Task<List<int>> ResolvePages(
            List<int> surahIds,
            List<int> juzNumbers,
            List<PageRangeInput> pageRanges,
            CancellationToken cancellationToken)
        {
            var pages = new HashSet<int>(); // to be distinct and sorted later !!!

            if (surahIds.Count > 0)
            {
                var surahs = await _quranContext.Surahs
                    .Where(s => surahIds.Contains(s.Id))
                    .Select(s => new { s.StartPage, s.EndPage })
                    .ToListAsync(cancellationToken);

                foreach (var surah in surahs)
                    for (int p = surah.StartPage; p <= surah.EndPage; p++)
                        pages.Add(p);
            }

            if (juzNumbers.Count > 0)
            {
                var juzs = await _quranContext.Juzs
                    .Where(j => juzNumbers.Contains(j.JuzNumber))
                    .Select(j => new { j.StartPage, j.EndPage })
                    .ToListAsync(cancellationToken);

                foreach (var juz in juzs)
                    for (int p = juz.StartPage; p <= juz.EndPage; p++)
                        pages.Add(p);
            }

            foreach (var range in pageRanges)
                for (int p = range.FromPage; p <= range.ToPage; p++)
                    pages.Add(p);

            // Return as distinct, ascending list
            return pages.OrderBy(p => p).ToList();
        }
    }
}
