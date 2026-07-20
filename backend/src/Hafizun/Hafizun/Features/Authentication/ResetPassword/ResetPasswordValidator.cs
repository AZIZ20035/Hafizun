using FluentValidation;
using Hafizun.Common.Validation;

namespace Hafizun.Features.Authentication.ResetPassword
{
    public class ResetPasswordValidator : AbstractValidator<ResetPasswordCommand>
    {
        public ResetPasswordValidator()
        {
            RuleFor(x => x.Email)
                .NotEmpty().WithMessage("أدخل بريدًا صحيحًا")
                .EmailAddress().WithMessage("أدخل بريدًا صحيحًا");

            RuleFor(x => x.Token)
                .NotEmpty().WithMessage("رابط إعادة التعيين غير صالح");

            RuleFor(x => x.NewPassword)
                .StrongPassword();

            RuleFor(x => x.ConfirmPassword)
                .NotEmpty().WithMessage("تأكيد كلمة المرور مطلوب.")
                .Equal(x => x.NewPassword).WithMessage("كلمتا المرور غير متطابقتين");
        }
    }
}
