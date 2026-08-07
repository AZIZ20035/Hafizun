using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Microsoft.AspNetCore.Identity;

namespace Hafizun.Features.Profile.ViewProfile
{
    public class ViewProfileHandler
    {
        private readonly UserManager<AppUser> userManager;
        private readonly ICurrentUser currentUser;

        public ViewProfileHandler(UserManager<AppUser> userManager, ICurrentUser currentUser)
        {
            this.userManager = userManager;
            this.currentUser = currentUser;
        }

        public async Task<RequestResult<ViewProfileResponse>> Handle()
        {
            var userId = currentUser.UserId;
            if(userId == null)
            {
                return RequestResult<ViewProfileResponse>.Failure(
                    default,
                    "المستخدم غير مسجل الدخول.",
                    ErrorCode.Unauthorized);
            }
            Console.WriteLine(userId);
            var user = await userManager.FindByIdAsync(userId);
            if (user == null || user.IsDeleted)
            {
                return RequestResult<ViewProfileResponse>.Failure(
                    default,
                    "لم يتم العثور على المستخدم.",
                    ErrorCode.NotFound);
            }
            var response = new ViewProfileResponse
            {
                FullName = user.FullName,
                UserName = user.UserName,
                Email = user.Email,
                PhoneNumber = user.PhoneNumber,
                ProfileImageUrl = user.ProfileImg,
                JoinedAt = user.CreatedAt,
                HasCompletedDashboardOnboarding = user.HasCompletedDashboardOnboarding,
                HasCompletedPlanWizardTour = user.HasCompletedPlanWizardTour
            };
            return RequestResult<ViewProfileResponse>.Success(
                response,
                "تم جلب بيانات الملف الشخصي بنجاح.");
        }
    }
}
