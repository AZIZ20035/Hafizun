using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Hafizun.Persistence;
using Microsoft.AspNetCore.Identity;

namespace Hafizun.Features.Authentication.ResetPassword
{
    public class ResetPasswordHandler
    {
        private const string InvalidLinkError = "رابط إعادة التعيين غير صالح أو انتهت صلاحيته";
        private const string SuccessMessage = "تم تغيير كلمة المرور بنجاح، يمكنك تسجيل الدخول الآن";

        private readonly UserManager<AppUser> _userManager;
        private readonly IRefreshTokenService _refreshTokenService;
        private readonly AppDbContext _context;
        private readonly ILogger<ResetPasswordHandler> _logger;

        public ResetPasswordHandler(
            UserManager<AppUser> userManager,
            IRefreshTokenService refreshTokenService,
            AppDbContext context,
            ILogger<ResetPasswordHandler> logger)
        {
            _userManager = userManager;
            _refreshTokenService = refreshTokenService;
            _context = context;
            _logger = logger;
        }

        public async Task<RequestResult<string>> Handle(ResetPasswordCommand command)
        {
            var user = await _userManager.FindByEmailAsync(command.Email);

            if (user is null)
            {
                return RequestResult<string>.Failure(string.Empty, InvalidLinkError, ErrorCode.BadRequest);
            }

            var result = await _userManager.ResetPasswordAsync(user, command.Token, command.NewPassword);

            if (!result.Succeeded)
            {
                _logger.LogWarning("Password reset failed for user {UserId}", user.Id);
                return RequestResult<string>.Failure(string.Empty, InvalidLinkError, ErrorCode.BadRequest);
            }

            // Revoke all active refresh tokens
            await _refreshTokenService.RevokeAllUserTokensAsync(user.Id);
            await _context.SaveChangesAsync();

            return RequestResult<string>.Success(string.Empty, SuccessMessage);
        }
    }
}
