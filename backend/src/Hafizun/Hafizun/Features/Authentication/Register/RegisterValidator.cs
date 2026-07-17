using FluentValidation;

namespace Hafizun.Features.Authentication.Register
{
    public class RegisterValidator : AbstractValidator<RegisterCommand>
    {
        public RegisterValidator()
        {
            RuleFor(x => x.FullName)
                .NotEmpty().WithMessage("الاسم الكامل مطلوب.")
                .MinimumLength(3).WithMessage("يجب ألا يقل الاسم الكامل عن 3 أحرف.")
                .MaximumLength(100).WithMessage("يجب ألا يتجاوز الاسم الكامل 100 حرف.");

            RuleFor(x => x.Email)
                .NotEmpty().WithMessage("البريد الإلكتروني مطلوب.")
                .EmailAddress().WithMessage("يرجى إدخال بريد إلكتروني صحيح.")
                .MaximumLength(150).WithMessage("يجب ألا يتجاوز البريد الإلكتروني 150 حرفاً.");

            RuleFor(x => x.UserName)
                .NotEmpty().WithMessage("اسم المستخدم مطلوب.")
                .MinimumLength(3).WithMessage("يجب ألا يقل اسم المستخدم عن 3 أحرف.")
                .MaximumLength(50).WithMessage("يجب ألا يتجاوز اسم المستخدم 50 حرفاً.")
                .Matches("^[a-zA-Z0-9_]*$").WithMessage("يمكن لاسم المستخدم أن يحتوي فقط على أحرف، أرقام، أو شرطة سفلية.");

            RuleFor(x => x.Password)
                .NotEmpty().WithMessage("كلمة المرور مطلوبة.")
                .MinimumLength(8).WithMessage("يجب ألا تقل كلمة المرور عن 8 أحرف.")
                .Matches("[A-Z]").WithMessage("يجب أن تحتوي كلمة المرور على حرف كبير واحد على الأقل.")
                .Matches("[a-z]").WithMessage("يجب أن تحتوي كلمة المرور على حرف صغير واحد على الأقل.")
                .Matches("[0-9]").WithMessage("يجب أن تحتوي كلمة المرور على رقم واحد على الأقل.")
                .Matches("[^a-zA-Z0-9]").WithMessage("يجب أن تحتوي كلمة المرور على رمز خاص واحد على الأقل.");

            RuleFor(x => x.PhoneNumber)
                .Matches(@"^\+?[1-9]\d{1,14}$").WithMessage("صيغة رقم الهاتف غير صحيحة.")
                .When(x => !string.IsNullOrEmpty(x.PhoneNumber));
        }
    }
}
