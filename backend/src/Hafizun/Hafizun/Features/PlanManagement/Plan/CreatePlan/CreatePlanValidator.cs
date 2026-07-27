using FluentValidation;
using Hafizun.Domain.Enums;

namespace Hafizun.Features.PlanManagement.Plan.CreatePlan
{
    public class CreatePlanValidator : AbstractValidator<CreatePlanCommand>
    {
        public CreatePlanValidator()
        {
            RuleFor(x => x.PlanName)
                .NotEmpty().WithMessage("اسم الخطة مطلوب.")
                .MaximumLength(200).WithMessage("يجب ألا يتجاوز اسم الخطة 200 حرف.");

            RuleFor(x => x.PagesCountPerSession)
                .GreaterThan(0).WithMessage("يجب أن يكون عدد الصفحات في الجلسة أكبر من صفر.");

            //RuleFor(x => x.MemorizationSessionDays)
            //    .NotEmpty().WithMessage("يجب اختيار يوم واحد على الأقل لجلسات التحفيظ.")
            //    .Must(days => days.All(d => Enum.IsDefined(typeof(Day), d)))
            //    .WithMessage("أحد أيام التحفيظ المحددة غير صحيح.");

            RuleFor(x => x.MemorizationSessionDays)
            .NotEmpty().WithMessage("يجب اختيار يوم واحد على الأقل لجلسات التحفيظ.")
            .When(x =>
                (x.MemorizationSurahIds?.Any() == true) ||
                (x.MemorizationJuzNumbers?.Any() == true) ||
                (x.MemorizationPageRanges?.Any() == true))
            .Must(days => days.All(d => Enum.IsDefined(typeof(Day), d)))
            .WithMessage("أحد أيام التحفيظ المحددة غير صحيح.");



            // At least one memorization source must be provided
            RuleFor(x => x)
                .Must(x =>
                    x.MemorizationSurahIds.Count > 0 ||
                    x.MemorizationJuzNumbers.Count > 0 ||
                    x.MemorizationPageRanges.Count > 0 ||
                    x.ReviewSurahIds.Count > 0 ||
                    x.ReviewJuzNumbers.Count > 0 ||
                    x.ReviewPageRanges.Count > 0
            )
            .WithMessage("يجب تحديد محتوى للحفظ او للمراجعة (سور، أجزاء، أو نطاق صفحات).");
            

            // Validate memorization page ranges
            RuleForEach(x => x.MemorizationPageRanges)
                .ChildRules(range =>
                {
                    range.RuleFor(r => r.FromPage)
                         .GreaterThan(0).WithMessage("صفحة البداية يجب أن تكون أكبر من صفر.");
                    range.RuleFor(r => r.ToPage)
                         .GreaterThanOrEqualTo(r => r.FromPage)
                         .WithMessage("صفحة النهاية يجب أن تكون مساوية أو أكبر من صفحة البداية.");
                    range.RuleFor(r => r.ToPage)
                         .LessThanOrEqualTo(604).WithMessage("صفحة النهاية لا يمكن أن تتجاوز 604.");
                });

            // Validate review page ranges
            RuleForEach(x => x.ReviewPageRanges)
                .ChildRules(range =>
                {
                    range.RuleFor(r => r.FromPage)
                         .GreaterThan(0).WithMessage("صفحة البداية للمراجعة يجب أن تكون أكبر من صفر.");
                    range.RuleFor(r => r.ToPage)
                         .GreaterThanOrEqualTo(r => r.FromPage)
                         .WithMessage("صفحة نهاية المراجعة يجب أن تكون مساوية أو أكبر من صفحة البداية.");
                    range.RuleFor(r => r.ToPage)
                         .LessThanOrEqualTo(604).WithMessage("صفحة نهاية المراجعة لا يمكن أن تتجاوز 604.");
                });

            // Validate Surah ID ranges (Quran has 114 Surahs)
            RuleForEach(x => x.MemorizationSurahIds)
                .InclusiveBetween(1, 114).WithMessage("رقم السورة يجب أن يكون بين 1 و114.");

            RuleForEach(x => x.ReviewSurahIds)
                .InclusiveBetween(1, 114).WithMessage("رقم سورة المراجعة يجب أن يكون بين 1 و114.");

            // Validate Juz number ranges (Quran has 30 Juz)
            RuleForEach(x => x.MemorizationJuzNumbers)
                .InclusiveBetween(1, 30).WithMessage("رقم الجزء يجب أن يكون بين 1 و30.");

            RuleForEach(x => x.ReviewJuzNumbers)
                .InclusiveBetween(1, 30).WithMessage("رقم جزء المراجعة يجب أن يكون بين 1 و30.");
        }
    }
}
