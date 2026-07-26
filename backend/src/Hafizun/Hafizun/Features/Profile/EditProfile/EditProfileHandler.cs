using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Hafizun.Features.Profile.EditProfile;
using Hafizun.Persistence;
using Microsoft.AspNetCore.Identity;

namespace Hafizun.Features.Profile.ProfileDetails
{
    public class EditProfileHandler
    {
        private readonly UserManager<AppUser> userManager;
        private readonly ICurrentUser currentUser;
        private readonly AppDbContext context;

        public EditProfileHandler(UserManager<AppUser> userManager,
            ICurrentUser currentUser,
            AppDbContext context)
        {
            this.userManager = userManager;
            this.currentUser = currentUser;
            this.context = context;
        }

        public async Task<RequestResult<EditProfileResponse>> Handle(EditProfileCommand command)
        {
            var userId = currentUser.UserId;
            if (userId == null) 
            {
                return RequestResult<EditProfileResponse>.Failure(
                    default,
                    "المستخدم غير مسجل الدخول.", 
                    ErrorCode.Unauthorized);
            }
            var user = await userManager.FindByIdAsync(userId);
            if (user == null || user.IsDeleted)
            {
                return RequestResult<EditProfileResponse>.Failure(
                    default,
                    "لم يتم العثور على المستخدم.",
                    ErrorCode.NotFound);
            }
            var IsUserNameExists = context.Users.Any(x => x.UserName == command.UserName &&
            !x.IsDeleted && x.Id != userId);
            if (IsUserNameExists)
            {
                return RequestResult<EditProfileResponse>.Failure(
                    default,
                    "اسم المستخدم موجود بالفعل.",
                    ErrorCode.BadRequest);
            }
            user.FullName = command.FullName;
            user.UserName = command.UserName;
            user.PhoneNumber = command.PhoneNumber;
            if (!string.IsNullOrEmpty(command.NewPassword))
            {
                var passwordCheck = await userManager.CheckPasswordAsync(user, command.CurrentPassword);
                if (!passwordCheck)
                {
                    return RequestResult<EditProfileResponse>.Failure(
                        default,
                        "كلمة المرور الحالية غير صحيحة.",
                        ErrorCode.BadRequest);
                }
                var result = await userManager.ChangePasswordAsync(user, command.CurrentPassword, command.NewPassword);
                if (!result.Succeeded)
                {
                    return RequestResult<EditProfileResponse>.Failure(
                        default,
                        "تعذر تغيير كلمة المرور.",
                        ErrorCode.BadRequest);
                }
            }
            var updateResult = await userManager.UpdateAsync(user);
            if (!updateResult.Succeeded)
            {
                return RequestResult<EditProfileResponse>.Failure(
                    default,
                    "تعذر تحديث البيانات الشخصية.",
                    ErrorCode.BadRequest);
            }
            return RequestResult<EditProfileResponse>.Success(
                new EditProfileResponse
                {
                    FullName = user.FullName,
                    UserName = user.UserName,
                    PhoneNumber = user.PhoneNumber,
                    JoinedAt = user.CreatedAt,
                    ProfileImageUrl = user.ProfileImg
                },
                "تم تحديث البيانات الشخصية بنجاح.");
        }
    }
}
