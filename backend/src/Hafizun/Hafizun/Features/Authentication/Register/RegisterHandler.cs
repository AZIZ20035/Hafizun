using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Microsoft.AspNetCore.Identity;

namespace Hafizun.Features.Authentication.Register
{
    public class RegisterHandler
    {
        private readonly UserManager<AppUser> userManager;
        private readonly IEmailConfirmationService _emailConfirmationService;
        private readonly ILogger<RegisterHandler> _logger;

        public RegisterHandler(
            UserManager<AppUser> userManager,
            IEmailConfirmationService emailConfirmationService,
            ILogger<RegisterHandler> logger)
        {
            this.userManager = userManager;
            _emailConfirmationService = emailConfirmationService;
            _logger = logger;
        }

        public async Task<IResult> Handle(RegisterCommand command)
        {
            AppUser user = new AppUser
            {
                FullName = command.FullName,
                UserName = command.UserName,
                Email = command.Email,
                PhoneNumber = command.PhoneNumber,
                CreatedAt = DateTime.UtcNow,
                EmailConfirmed = false
            };

            var result = await userManager.CreateAsync(user, command.Password);

            if (!result.Succeeded)
            {
                var errorMessage = string.Join(" ", result.Errors.Select(e => e.Description));
                return Results.BadRequest(
                    EndpointResponse<string>.Failure(string.Empty, errorMessage, ErrorCode.BadRequest));
            }

            try
            {
                await _emailConfirmationService.SendConfirmationEmailAsync(user);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to send confirmation email for user {UserId}", user.Id);
                return Results.Ok(
                    EndpointResponse<string>.Success(
                        string.Empty,
                        "تم التسجيل بنجاح، لكن تعذر إرسال رسالة التأكيد. يرجى استخدام إعادة إرسال رسالة التأكيد."));
            }

            return Results.Ok(
                EndpointResponse<string>.Success(
                    string.Empty,
                    "تم التسجيل بنجاح. يرجى التحقق من بريدك الإلكتروني لتأكيد الحساب قبل تسجيل الدخول."));
        }
    }
}
