using FluentValidation;

namespace Hafizun.Features.Recitation.EndSession
{
    public class EndSessionValidator : AbstractValidator<EndSessionCommand>
    {
        public EndSessionValidator()
        {
            RuleFor(x => x.SessionId)
            .NotEmpty()
            .WithMessage("رقم الجلسة مطلوب.");

            RuleFor(x => x.DurationSeconds)
            .GreaterThanOrEqualTo(0)
            .When(x => x.DurationSeconds.HasValue)
            .WithMessage("مدة الجلسة يجب أن تكون أكبر من أو تساوي الصفر.");
        }
    }
}
