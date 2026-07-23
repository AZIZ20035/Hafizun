using FluentValidation;

namespace Hafizun.Features.Profile.ChangeProfilePhoto
{
    public class ChangeProfilePhotoValidator : AbstractValidator<ChangeProfilePhotoCommand>
    {
        private const int MaxFileSize = 5 * 1024 * 1024;
        private static readonly string[] AllowedExtensions =
        [
            ".jpg",
            ".jpeg",
            ".png",
            ".webp"
        ];
        private static readonly string[] AllowedContentTypes =
        [
            "image/jpeg",
            "image/png",
            "image/webp"
        ];
        public ChangeProfilePhotoValidator()
        {
            RuleFor(x => x.ProfilePhoto)
                .NotNull()
                .WithMessage("يرجى اختيار صورة.");

            RuleFor(x => x.ProfilePhoto)
                .Must(file => file.Length <= MaxFileSize)
                .WithMessage("يجب ألا يتجاوز حجم الصورة 5 ميجابايت.");

            RuleFor(x => x.ProfilePhoto)
                .Must(HaveValidExtension)
                .WithMessage("صيغة الصورة غير مدعومة.");

            RuleFor(x => x.ProfilePhoto)
                .Must(HaveValidContentType)
                .WithMessage("نوع الصورة غير مدعوم.");
        }

        private static bool HaveValidExtension(IFormFile file)
        {
            var extension = Path.GetExtension(file.FileName);

            return AllowedExtensions.Contains(
                extension,
                StringComparer.OrdinalIgnoreCase);
        }

        private static bool HaveValidContentType(IFormFile file)
        {
            return AllowedContentTypes.Contains(
                file.ContentType,
                StringComparer.OrdinalIgnoreCase);
        }
    }
}
