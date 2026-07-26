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
        }
    }
}
