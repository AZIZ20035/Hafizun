using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Microsoft.AspNetCore.Identity;

namespace Hafizun.Features.Profile.CompleteOnboarding
{
    public class CompleteOnboardingHandler
    {
        private readonly UserManager<AppUser> userManager;
        private readonly ICurrentUser currentUser;

        public CompleteOnboardingHandler(UserManager<AppUser> userManager, ICurrentUser currentUser)
        {
            this.userManager = userManager;
            this.currentUser = currentUser;
        }

        public async Task<RequestResult<CompleteOnboardingResponse>> Handle(CompleteOnboardingCommand command)
        {
            var userId = currentUser.UserId;
            if (userId == null)
            {
                return RequestResult<CompleteOnboardingResponse>.Failure(
                    default,
                    "المستخدم غير مسجل الدخول.",
                    ErrorCode.Unauthorized);
            }

            var user = await userManager.FindByIdAsync(userId);
            if (user == null || user.IsDeleted)
            {
                return RequestResult<CompleteOnboardingResponse>.Failure(
                    default,
                    "لم يتم العثور على المستخدم.",
                    ErrorCode.NotFound);
            }

            var now = DateTime.UtcNow;
            var kind = command.TourKind.Trim();

            if (kind.Equals("dashboard", StringComparison.OrdinalIgnoreCase))
            {
                if (!user.HasCompletedDashboardOnboarding)
                {
                    user.HasCompletedDashboardOnboarding = true;
                    user.DashboardOnboardingCompletedAt = now;
                }
            }
            else if (kind.Equals("planWizard", StringComparison.OrdinalIgnoreCase))
            {
                if (!user.HasCompletedPlanWizardTour)
                {
                    user.HasCompletedPlanWizardTour = true;
                    user.PlanWizardTourCompletedAt = now;
                }
            }
            else
            {
                return RequestResult<CompleteOnboardingResponse>.Failure(
                    default,
                    "نوع الجولة غير صالح.",
                    ErrorCode.BadRequest);
            }

            var updateResult = await userManager.UpdateAsync(user);
            if (!updateResult.Succeeded)
            {
                return RequestResult<CompleteOnboardingResponse>.Failure(
                    default,
                    "تعذر تحديث حالة الدليل.",
                    ErrorCode.BadRequest);
            }

            return RequestResult<CompleteOnboardingResponse>.Success(
                new CompleteOnboardingResponse
                {
                    HasCompletedDashboardOnboarding = user.HasCompletedDashboardOnboarding,
                    HasCompletedPlanWizardTour = user.HasCompletedPlanWizardTour
                },
                "تم تحديث حالة الدليل بنجاح.");
        }
    }
}
