using FluentValidation;

namespace Hafizun.Features.Authentication.ForgotPassword
{
    public class ForgotPasswordCommandValidator : AbstractValidator<ForgotPasswordCommand>
    {
        public ForgotPasswordCommandValidator()
        {
            RuleFor(x => x.Email)
                .NotEmpty().WithMessage("أدخل بريدًا صحيحًا")
                .EmailAddress().WithMessage("أدخل بريدًا صحيحًا");
        }
    }
}
