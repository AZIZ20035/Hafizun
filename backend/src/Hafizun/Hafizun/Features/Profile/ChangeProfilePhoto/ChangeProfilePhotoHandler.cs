using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Hafizun.Persistence;
using Microsoft.AspNetCore.Identity;

namespace Hafizun.Features.Profile.ChangeProfilePhoto
{
    public class ChangeProfilePhotoHandler
    {
        private readonly UserManager<AppUser> userManager;
        private readonly ICurrentUser currentUser;
        private readonly IWebHostEnvironment webHost;
        private readonly AppDbContext context;

        public ChangeProfilePhotoHandler(UserManager<AppUser> userManager,
            ICurrentUser currentUser,
            IWebHostEnvironment webHost,
            AppDbContext context)
        {
            this.userManager = userManager;
            this.currentUser = currentUser;
            this.webHost = webHost;
            this.context = context;
        }

        public async Task<RequestResult<ChangeProfilePhotoResponse>> Handle(ChangeProfilePhotoCommand command)
        {
            var userId = currentUser.UserId;
            if(userId == null)
            {
                return RequestResult<ChangeProfilePhotoResponse>.Failure(
                    default,
                    "المستخدم غير مسجل الدخول.",
                    ErrorCode.Unauthorized);
            }
            var user = await userManager.FindByIdAsync(userId);
            if (user == null || user.IsDeleted)
            {
                return RequestResult<ChangeProfilePhotoResponse>.Failure(
                    default,
                    "لم يتم العثور على المستخدم.",
                    ErrorCode.NotFound);
            }
            var uploadsPath = Path.Combine(
                webHost.WebRootPath,
                "uploads",
                "profile-images");
            foreach (var file in Directory.GetFiles(uploadsPath, $"{user.Id}.*"))
            {
                File.Delete(file);
            }
            var extension = Path.GetExtension(command.ProfilePhoto.FileName);
            var fileName = $"{user.Id}{extension}";

            var relativePath = Path.Combine(
                "uploads",
                "profile-images",
                fileName);

            var fullPath = Path.Combine(
                uploadsPath,
                fileName);

            await using var stream = new FileStream(
                fullPath,
                FileMode.Create);

            await command.ProfilePhoto.CopyToAsync(stream);
            user.ProfileImg = relativePath.Replace("\\", "/");

            var result = await userManager.UpdateAsync(user);
            if (!result.Succeeded)
            {
                if (File.Exists(fullPath))
                {
                    File.Delete(fullPath);
                }
                return RequestResult<ChangeProfilePhotoResponse>.Failure(
                    default,
                    "حدث خطأ أثناء تحديث صورة الملف الشخصي.",
                    ErrorCode.InternalServerError);
            }
            return RequestResult<ChangeProfilePhotoResponse>.Success(
                new ChangeProfilePhotoResponse
                {
                    ProfilePhotoUrl = user.ProfileImg
                },
                "تم تحديث صورة الملف الشخصي بنجاح.");
        }
    }
}
