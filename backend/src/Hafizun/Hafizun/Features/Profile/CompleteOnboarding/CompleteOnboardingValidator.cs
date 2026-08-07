using FluentValidation;

namespace Hafizun.Features.Profile.CompleteOnboarding
{
    public class CompleteOnboardingValidator : AbstractValidator<CompleteOnboardingCommand>
    {
        public static readonly string[] AllowedTourKinds = ["dashboard", "planWizard"];

        public CompleteOnboardingValidator()
        {
            RuleFor(x => x.TourKind)
                .NotEmpty().WithMessage("نوع الجولة مطلوب.")
                .Must(kind => AllowedTourKinds.Contains(kind, StringComparer.OrdinalIgnoreCase))
                .WithMessage("نوع الجولة غير صالح. القيم المسموحة: dashboard أو planWizard.");
        }
    }
}
