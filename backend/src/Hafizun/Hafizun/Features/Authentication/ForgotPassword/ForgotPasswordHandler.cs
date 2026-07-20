using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Microsoft.AspNetCore.Identity;

namespace Hafizun.Features.Authentication.ForgotPassword
{
    public class ForgotPasswordHandler
    {
        private const string GenericSuccess = "تحقق من بريدك، أرسلنا رابط الاستعادة";

        private readonly UserManager<AppUser> _userManager;
        private readonly IPasswordResetEmailService _resetEmailService;
        private readonly ILogger<ForgotPasswordHandler> _logger;

        public ForgotPasswordHandler(UserManager<AppUser> userManager, IPasswordResetEmailService resetEmailService,
            ILogger<ForgotPasswordHandler> logger)
        {
            _userManager = userManager;
            _resetEmailService = resetEmailService;
            _logger = logger;
        }

        public async Task<RequestResult<string>> Handle(ForgotPasswordCommand command, CancellationToken cancellationToken = default)
        {
            var user = await _userManager.FindByEmailAsync(command.Email);

            if (user is null || !user.EmailConfirmed)
            {
                return RequestResult<string>.Success(string.Empty, GenericSuccess);
            }

            /*
            if (!user.EmailConfirmed)
            {
                return RequestResult<string>.Failure(string.Empty, "البريد الإلكتروني غير مؤكد", ErrorCode.Forbidden);
            }
            */

            var token = await _userManager.GeneratePasswordResetTokenAsync(user);

            try
            {
                await _resetEmailService.SendAsync(user, token, cancellationToken);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to send password reset email for user {UserId}", user.Id);
            }

            return RequestResult<string>.Success(string.Empty, GenericSuccess);
        }
    }
}
