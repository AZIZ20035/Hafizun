using FluentValidation;

namespace Hafizun.Features.Authentication.ResetPassword
{
    public class ResetPasswordCommandValidator : AbstractValidator<ResetPasswordCommand>
    {
        public ResetPasswordCommandValidator()
        {
            RuleFor(x => x.Email)
                .NotEmpty().WithMessage("أدخل بريدًا صحيحًا")
                .EmailAddress().WithMessage("أدخل بريدًا صحيحًا");

            RuleFor(x => x.Token)
                .NotEmpty().WithMessage("رابط إعادة التعيين غير صالح");

            RuleFor(x => x.NewPassword)
                .NotEmpty().WithMessage("كلمة المرور مطلوبة.")
                .MinimumLength(8).WithMessage("يجب ألا تقل كلمة المرور عن 8 أحرف.")
                .Matches("[A-Z]").WithMessage("يجب أن تحتوي كلمة المرور على حرف كبير واحد على الأقل.")
                .Matches("[a-z]").WithMessage("يجب أن تحتوي كلمة المرور على حرف صغير واحد على الأقل.")
                .Matches("[0-9]").WithMessage("يجب أن تحتوي كلمة المرور على رقم واحد على الأقل.")
                .Matches("[^a-zA-Z0-9]").WithMessage("يجب أن تحتوي كلمة المرور على رمز خاص واحد على الأقل.");

            RuleFor(x => x.ConfirmPassword)
                .NotEmpty().WithMessage("تأكيد كلمة المرور مطلوب.")
                .Equal(x => x.NewPassword).WithMessage("كلمتا المرور غير متطابقتين");
        }
    }
}
