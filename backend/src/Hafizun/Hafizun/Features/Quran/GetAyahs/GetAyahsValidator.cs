using FluentValidation;

namespace Hafizun.Features.Quran.GetAyahs
{
    public class GetAyahsValidator : AbstractValidator<GetAyahsQuery>
    {
        public GetAyahsValidator()
        {
            RuleFor(x => x.SurahNumber)
                .InclusiveBetween(1, 114)
                .WithMessage("رقم السورة يجب أن يكون بين 1 و 114.");

            RuleFor(x => x.StartAyah)
                .GreaterThan(0)
                .WithMessage("رقم الآية يجب أن يكون أكبر من 0.");

            RuleFor(x => x.EndAyah)
                .GreaterThan(0)
                .WithMessage("رقم الآية يجب أن يكون أكبر من 0.");

            RuleFor(x => x)
                .Must(x => x.EndAyah >= x.StartAyah)
                .WithMessage("رقم الآية النهاية يجب أن يكون أكبر من أو يساوي رقم الآية البداية.");
        }
    }
}
