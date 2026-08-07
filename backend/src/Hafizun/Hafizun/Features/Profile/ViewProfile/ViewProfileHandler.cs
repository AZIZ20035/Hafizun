using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Hafizun.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.Profile.ViewProfile
{
    public class ViewProfileHandler
    {
        private readonly UserManager<AppUser> userManager;
        private readonly ICurrentUser currentUser;
        private readonly AppDbContext context;

        public ViewProfileHandler(
            UserManager<AppUser> userManager,
            ICurrentUser currentUser,
            AppDbContext context)
        {
            this.userManager = userManager;
            this.currentUser = currentUser;
            this.context = context;
        }

        public async Task<RequestResult<ViewProfileResponse>> Handle()
        {
            var userId = currentUser.UserId;
            if (userId == null)
            {
                return RequestResult<ViewProfileResponse>.Failure(
                    default,
                    "المستخدم غير مسجل الدخول.",
                    ErrorCode.Unauthorized);
            }

            var user = await userManager.FindByIdAsync(userId);
            if (user == null || user.IsDeleted)
            {
                return RequestResult<ViewProfileResponse>.Failure(
                    default,
                    "لم يتم العثور على المستخدم.",
                    ErrorCode.NotFound);
            }

            Guid? currentPlanId = user.CurrentPlanId;
            if (currentPlanId.HasValue)
            {
                var stillOwnsPlan = await context.Plans.AsNoTracking().AnyAsync(p =>
                    p.Id == currentPlanId.Value && p.UserId == userId);
                if (!stillOwnsPlan)
                {
                    user.CurrentPlanId = null;
                    await userManager.UpdateAsync(user);
                    currentPlanId = null;
                }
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
                HasCompletedPlanWizardTour = user.HasCompletedPlanWizardTour,
                CurrentPlanId = currentPlanId
            };
            return RequestResult<ViewProfileResponse>.Success(
                response,
                "تم جلب بيانات الملف الشخصي بنجاح.");
        }
    }
}
