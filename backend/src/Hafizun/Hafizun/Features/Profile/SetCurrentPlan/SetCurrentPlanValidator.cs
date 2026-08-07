using FluentValidation;

namespace Hafizun.Features.Profile.SetCurrentPlan
{
    public class SetCurrentPlanValidator : AbstractValidator<SetCurrentPlanCommand>
    {
        public SetCurrentPlanValidator()
        {
            RuleFor(x => x.PlanId)
                .NotEmpty().WithMessage("معرّف الخطة مطلوب.");
        }
    }
}
