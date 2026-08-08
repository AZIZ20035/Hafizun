using Hafizun.Domain.Enums;
using Hafizun.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.PlanManagement.Plan.EditPlan
{
    public class EditPlanHandler : IRequestHandler<EditPlanCommand, EditPlanResult?>
    {
        private readonly AppDbContext _context;
        private readonly QuranDbContext _quranContext;

        public EditPlanHandler(AppDbContext context, QuranDbContext quranContext)
        {
            _context = context;
            _quranContext = quranContext;
        }

        public async Task<EditPlanResult?> Handle(EditPlanCommand request, CancellationToken cancellationToken)
        {
            var plan = await _context.Plans
                .FirstOrDefaultAsync(p => p.Id == request.PlanId && p.UserId == request.UserId && !p.IsDeleted, cancellationToken);

            if (plan == null)
            {
                return null;
            }

            var memorizationPages = await ResolvePages(
                request.MemorizationSurahIds,
                request.MemorizationJuzNumbers,
                request.MemorizationPageRanges,
                cancellationToken);

            var reviewPages = await ResolvePages(
                request.ReviewSurahIds,
                request.ReviewJuzNumbers,
                request.ReviewPageRanges,
                cancellationToken);

            var now = DateTime.UtcNow;

            plan.PlanName = request.PlanName;
            plan.MemorizationSessionDays = request.MemorizationSessionDays;
            plan.PagesCountPerSession = request.PagesCountPerSession;

            plan.MemorizationSurahIds = request.MemorizationSurahIds;
            plan.MemorizationJuzNumbers = request.MemorizationJuzNumbers;
            plan.MemorizationPageNumbers = memorizationPages;

            plan.ReviewSurahIds = request.ReviewSurahIds;
            plan.ReviewJuzNumbers = request.ReviewJuzNumbers;
            plan.ReviewPageNumbers = reviewPages;

            plan.NextGenerationDate = now.AddDays(7);
            plan.UpdatedAt = now;

            return new EditPlanResult
            {
                PlanId = plan.Id,
                ResolvedMemorizationPages = memorizationPages,
                ResolvedReviewPages = reviewPages,
                PagesPerSession = request.PagesCountPerSession,
                MemorizationSessionDays = request.MemorizationSessionDays
            };
        }

        private async Task<List<int>> ResolvePages(
            List<int> surahIds,
            List<int> juzNumbers,
            List<PageRangeInput> pageRanges,
            CancellationToken cancellationToken)
        {
            var pages = new HashSet<int>();

            if (surahIds.Count > 0)
            {
                var surahs = await _quranContext.Surahs
                    .Where(s => surahIds.Contains(s.Id))
                    .Select(s => new { s.StartPage, s.EndPage })
                    .ToListAsync(cancellationToken);

                foreach (var surah in surahs)
                {
                    for (int page = surah.StartPage; page <= surah.EndPage; page++)
                    {
                        pages.Add(page);
                    }
                }
            }

            if (juzNumbers.Count > 0)
            {
                var juzs = await _quranContext.Juzs
                    .Where(j => juzNumbers.Contains(j.JuzNumber))
                    .Select(j => new { j.StartPage, j.EndPage })
                    .ToListAsync(cancellationToken);

                foreach (var juz in juzs)
                {
                    for (int page = juz.StartPage; page <= juz.EndPage; page++)
                    {
                        pages.Add(page);
                    }
                }
            }

            foreach (var range in pageRanges)
            {
                for (int page = range.FromPage; page <= range.ToPage; page++)
                {
                    pages.Add(page);
                }
            }

            return pages.OrderBy(page => page).ToList();
        }
    }
}