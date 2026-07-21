using FluentValidation;

namespace Hafizun.Features.Authentication.ForgotPassword
{
    public class ForgotPasswordValidator : AbstractValidator<ForgotPasswordCommand>
    {
        public ForgotPasswordValidator()
        {
            RuleFor(x => x.Email)
                .NotEmpty().WithMessage("أدخل بريدًا صحيحًا")
                .EmailAddress().WithMessage("أدخل بريدًا صحيحًا");
        }
    }
}
