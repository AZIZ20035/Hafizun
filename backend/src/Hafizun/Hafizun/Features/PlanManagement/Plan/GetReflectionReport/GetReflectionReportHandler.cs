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

			var reports = new List<ReportDto>
            {
	            new ReportDto
	            {
					Id = Guid.NewGuid(),

					Summary = "أداؤك هذا الأسبوع ممتاز! لقد حققت تحسناً ملحوظاً في الدقة من 82% إلى 87.5% مع 3 جلسات مراجعة استغرقت 3 ساعات و45 دقيقة. هذا التقدم يدل على التزامك وجديتك في تحسين حفظك للقرآن الكريم. استمر في هذا النهج المتواصل.",

		            BestPracticeTimeRecommendation = "بناءً على بيانات جلساتك، أنصحك بالتركيز على الجلسات الصباحية (مثل جلسة الساعة 05:30 التي حققت فيها دقة 95%) حيث يكون الذهن أكثر صفاءً وتركيزاً. حاول تخصيص وقت مبكر من اليوم للمراجعة لتحقيق أفضل النتائج.",

		            FocusAreas = "تحتاج إلى تركيز خاص على سورة البقرة، خاصة في الآية 23 حيث واجهت خطأ في استبدال كلمة بأخرى. كما أن جلسة المساء (23:15) التي حققت دقة 70% تشير إلى أن وقت المراجعة المتأخر قد يؤثر على تركيزك، لذا تحتاج إلى تحسين جودة المراجعة في الأوقات المسائية.",

		            NextSessionAdvice = "للجلسة القادمة، ركز على مراجعة سورة البقرة بدقة، خاصة الآية 23، مع تكرارها عدة مرات لترسيخ الكلمات الصحيحة. حاول أن تجعل الجلسة في وقت مبكر من اليوم، وابدأ بمراجعة السور التي واجهت فيها صعوبة قبل الانتقال إلى سورة آل عمران.",

		            CreatedAt = DateTime.UtcNow.AddDays(-2)
	            },

	            new ReportDto
	            {
                    Id = Guid.NewGuid(),
		            Summary = "أداءك هذا الأسبوع جيد جداً! ارتفعت دقتك من 76% إلى 84% مع 4 جلسات مراجعة استغرقت 4 ساعات و20 دقيقة. يظهر هذا التحسن تقدماً واضحاً في قدرتك على تذكر الآيات بشكل أكثر دقة وثباتاً.",

		            BestPracticeTimeRecommendation = "تشير بيانات جلساتك إلى أن أفضل وقت للمراجعة هو الفترة الصباحية بين الساعة 05:00 و07:00، حيث كانت دقتك أعلى وأكثر استقراراً. حاول الحفاظ على هذا الوقت كموعد ثابت للمراجعة اليومية.",

		            FocusAreas = "ينبغي التركيز أكثر على سورة آل عمران، خصوصاً الآيات التي تحتوي على كلمات متشابهة. كما يُلاحظ انخفاض الدقة في الجلسات الطويلة، لذلك حاول تقسيم المراجعة إلى جلسات أقصر وأكثر تركيزاً.",

		            NextSessionAdvice = "في الجلسة القادمة، ابدأ بمراجعة الآيات التي أخطأت فيها خلال الجلسات السابقة، ثم انتقل إلى سورة آل عمران. كرر الآيات الصعبة عدة مرات، وحاول الحفاظ على جلسة قصيرة ومركزة في الفترة الصباحية.",

		            CreatedAt = DateTime.UtcNow.AddDays(-1)
	            }
            };
			//await _context.Reports
			//    .AsNoTracking()
			//    .Where(r => r.PlanId == request.PlanId)
			//    .OrderByDescending(r => r.CreatedAt)
			//    .Select(r => new ReportDto
			//    {
			//        Id = r.Id,
			//        Summary = r.Summary,
			//        BestPracticeTimeRecommendation = r.BestPracticeTimeRecommendation,
			//        FocusAreas = r.FocusAreas,
			//        NextSessionAdvice = r.NextSessionAdvice,
			//        CreatedAt = r.CreatedAt
			//    })
			//    .Take(2)
			//    .ToListAsync(cancellationToken);

			var currentReport = reports.Count > 0 ? reports[0] : null;
            var previousReport = reports.Count > 1 ? reports[1] : null;

            var now = DateTime.UtcNow;

            var sessionAccuracies = new List<SessionAccuracyDto>
            {
                new() { Date = now.AddDays(-16), Accuracy = 82.5m },
                new() { Date = now.AddDays(-14), Accuracy = 87.0m },
                new() { Date = now.AddDays(-8), Accuracy = 89.0m },
                new() { Date = now.AddDays(-6), Accuracy = 92.0m },
            };

            var revisionAccuracies = new List<SessionAccuracyDto>
            {
                new() { Date = now.AddDays(-6), Accuracy = 79.0m },
                new() { Date = now.AddDays(-5), Accuracy = 83.5m },
                new() { Date = now.AddDays(-4), Accuracy = 88.0m },
                new() { Date = now.AddDays(-3), Accuracy = 84.0m },
                new() { Date = now.AddDays(-2), Accuracy = 86.5m },
                new() { Date = now.AddDays(-1), Accuracy = 90.0m },
                new() { Date = now.AddDays(0), Accuracy = 92.5m }
            };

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
