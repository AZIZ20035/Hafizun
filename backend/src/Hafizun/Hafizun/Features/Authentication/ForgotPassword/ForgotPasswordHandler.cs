using Hafizun.Common.Contracts;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Microsoft.AspNetCore.Identity;

namespace Hafizun.Features.Authentication.ForgotPassword
{
    public class ForgotPasswordHandler
    {
        // Generic response — same text for all cases to prevent user enumeration.
        private const string GenericSuccess = "تحقق من بريدك، أرسلنا رابط الاستعادة";

        private readonly UserManager<AppUser> _userManager;
        private readonly IPasswordResetEmailService _resetEmailService;
        private readonly ILogger<ForgotPasswordHandler> _logger;

        public ForgotPasswordHandler(
            UserManager<AppUser> userManager,
            IPasswordResetEmailService resetEmailService,
            ILogger<ForgotPasswordHandler> logger)
        {
            _userManager = userManager;
            _resetEmailService = resetEmailService;
            _logger = logger;
        }

        public async Task<RequestResult<string>> Handle(ForgotPasswordCommand command, CancellationToken cancellationToken = default)
        {
            var user = await _userManager.FindByEmailAsync(command.Email);

            // Return generic success when user does not exist — prevents user enumeration.
            if (user is null)
            {
                return RequestResult<string>.Success(string.Empty, GenericSuccess);
            }

            // Return generic success when email is not confirmed — do not send reset link.
            if (!user.EmailConfirmed)
            {
                return RequestResult<string>.Success(string.Empty, GenericSuccess);
            }

            // Generate the Identity password reset token (uses DataProtection, valid for 24h).
            var token = await _userManager.GeneratePasswordResetTokenAsync(user);

            try
            {
                await _resetEmailService.SendAsync(user, token, cancellationToken);
            }
            catch (Exception ex)
            {
                // Log without token or full URL — follow same pattern as RegisterHandler.
                _logger.LogError(ex, "Failed to send password reset email for user {UserId}", user.Id);
            }

            return RequestResult<string>.Success(string.Empty, GenericSuccess);
        }
    }
}
