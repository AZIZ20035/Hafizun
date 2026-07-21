using Hafizun.Common.Contracts;
using Hafizun.Common.options;
using Hafizun.Domain.Entities;
using Microsoft.Extensions.Options;

namespace Hafizun.Common.Services
{
    /// <summary>
    /// Sends a password reset email via the existing SMTP service.
    /// Reuses EmailSettings (including FrontendBaseUrl) already configured in the project.
    /// </summary>
    public class PasswordResetEmailService : IPasswordResetEmailService
    {
        private readonly IEmailService _emailService;
        private readonly EmailSettings _settings;
        private readonly ILogger<PasswordResetEmailService> _logger;

        public PasswordResetEmailService(
            IEmailService emailService,
            IOptions<EmailSettings> options,
            ILogger<PasswordResetEmailService> logger)
        {
            _emailService = emailService;
            _settings = options.Value;
            _logger = logger;
        }

        public async Task SendAsync(AppUser user, string passwordResetToken, CancellationToken cancellationToken = default)
        {
            // Build reset URL using configuration — never hardcode the host.
            var frontendBase = string.IsNullOrWhiteSpace(_settings.FrontendBaseUrl)
                ? _settings.AppBaseUrl
                : _settings.FrontendBaseUrl;

            var baseUrl = frontendBase.TrimEnd('/');
            var encodedEmail = Uri.EscapeDataString(user.Email!);
            var encodedToken = Uri.EscapeDataString(passwordResetToken);
            var resetLink = $"{baseUrl}/auth/reset-password?email={encodedEmail}&token={encodedToken}";

            // Log intent only — never log the token or the full reset URL.
            _logger.LogInformation("Sending password reset email to user {UserId}", user.Id);

            var subject = "إعادة تعيين كلمة المرور - حافظين";
            var body = $"""
                <div dir="rtl" style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
                    <h2 style="color: #1a1a2e;">حافظين</h2>
                    <p>مرحباً {user.FullName}،</p>
                    <p>تلقينا طلباً لإعادة تعيين كلمة المرور الخاصة بحسابك.</p>
                    <p>انقر على الزر أدناه لإعادة تعيين كلمة المرور:</p>
                    <p style="text-align: center; margin: 30px 0;">
                        <a href="{resetLink}"
                           style="background-color: #0ca8284d; color: #ffffff; padding: 12px 28px;
                                  text-decoration: none; border-radius: 6px; font-size: 16px;">
                            إعادة تعيين كلمة المرور
                        </a>
                    </p>
                    <p style="color: #666; font-size: 14px;">
                        هذا الرابط صالح لمدة محدودة (24 ساعة). بعد انتهاء الصلاحية ستحتاج إلى طلب رابط جديد.
                    </p>
                    <p style="color: #666; font-size: 14px;">
                        إذا لم تطلب إعادة تعيين كلمة المرور، يمكنك تجاهل هذا البريد بأمان.
                    </p>
                </div>
                """;

            await _emailService.SendEmailAsync(user.Email!, subject, body, cancellationToken);
        }
    }
}
