using Hafizun.Common.Contracts;
using Hafizun.Common.options;
using Hafizun.Domain.Entities;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;

namespace Hafizun.Common.Services
{
    public class EmailConfirmationService : IEmailConfirmationService
    {
        private readonly UserManager<AppUser> _userManager;
        private readonly IEmailService _emailService;
        private readonly EmailSettings _emailSettings;

        public EmailConfirmationService(
            UserManager<AppUser> userManager,
            IEmailService emailService,
            IOptions<EmailSettings> emailSettings)
        {
            _userManager = userManager;
            _emailService = emailService;
            _emailSettings = emailSettings.Value;
        }

        public async Task SendConfirmationEmailAsync(AppUser user, CancellationToken cancellationToken = default)
        {
            var token = await _userManager.GenerateEmailConfirmationTokenAsync(user);
            var encodedToken = Uri.EscapeDataString(token);
            var frontendBase = string.IsNullOrWhiteSpace(_emailSettings.FrontendBaseUrl)
                ? _emailSettings.AppBaseUrl
                : _emailSettings.FrontendBaseUrl;
            var baseUrl = frontendBase.TrimEnd('/');
            var confirmationLink = $"{baseUrl}/auth/email-confirmed?userId={user.Id}&token={encodedToken}";

            var subject = "Confirm your Hafizun email";
            var body = $"""
				<p>Hello {user.FullName},</p>
				<p>Thanks for registering with Hafizun. Please confirm your email by clicking the link below:</p>
				<p><a href="{confirmationLink}">Confirm email</a></p>
				<p>If you did not create this account, you can ignore this message.</p>
				<p>This link expires after a limited time.</p>
				""";

            await _emailService.SendEmailAsync(user.Email!, subject, body, cancellationToken);
        }
    }
}
