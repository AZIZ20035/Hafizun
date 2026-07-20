using FluentValidation;
using Hafizun.Common.Validation;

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
                .StrongPassword();

            RuleFor(x => x.PhoneNumber)
                .Matches(@"^\+?[1-9]\d{1,14}$").WithMessage("صيغة رقم الهاتف غير صحيحة.")
                .When(x => !string.IsNullOrEmpty(x.PhoneNumber));
        }
    }
}
