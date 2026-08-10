using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Hafizun.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.Profile.SetCurrentPlan
{
    public class SetCurrentPlanHandler
    {
        private readonly UserManager<AppUser> userManager;
        private readonly ICurrentUser currentUser;
        private readonly AppDbContext context;

        public SetCurrentPlanHandler(
            UserManager<AppUser> userManager,
            ICurrentUser currentUser,
            AppDbContext context)
        {
            this.userManager = userManager;
            this.currentUser = currentUser;
            this.context = context;
        }

        public async Task<RequestResult<SetCurrentPlanResponse>> Handle(SetCurrentPlanCommand command)
        {
            var userId = currentUser.UserId;
            if (userId == null)
            {
                return RequestResult<SetCurrentPlanResponse>.Failure(
                    default,
                    "المستخدم غير مسجل الدخول.",
                    ErrorCode.Unauthorized);
            }

            var user = await userManager.FindByIdAsync(userId);
            if (user == null || user.IsDeleted)
            {
                return RequestResult<SetCurrentPlanResponse>.Failure(
                    default,
                    "لم يتم العثور على المستخدم.",
                    ErrorCode.NotFound);
            }

            var ownsPlan = await context.Plans.AsNoTracking().AnyAsync(p =>
                p.Id == command.PlanId && p.UserId == userId);
            if (!ownsPlan)
            {
                return RequestResult<SetCurrentPlanResponse>.Failure(
                    default,
                    "الخطة غير موجودة أو لا تملك صلاحية الوصول إليها.",
                    ErrorCode.NotFound);
            }

            user.CurrentPlanId = command.PlanId;
            var updateResult = await userManager.UpdateAsync(user);
            if (!updateResult.Succeeded)
            {
                return RequestResult<SetCurrentPlanResponse>.Failure(
                    default,
                    "تعذر حفظ الخطة الحالية.",
                    ErrorCode.BadRequest);
            }

            return RequestResult<SetCurrentPlanResponse>.Success(
                new SetCurrentPlanResponse { CurrentPlanId = command.PlanId },
                "تم تعيين الخطة الحالية بنجاح.");
        }
    }
}
