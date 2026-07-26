using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Common.Services;
using Hafizun.Domain.Entities;
using Hafizun.Features.FreeRecitation.SessionStore;
using Hafizun.Features.Recitation.StartSession;
using Microsoft.AspNetCore.Identity;

namespace Hafizun.Features.Recitation.EndSession
{
    public class EndSessionHandler
    {
        private readonly ICurrentUser currentUser;
        private readonly UserManager<AppUser> userManager;
        private readonly IRecitationSessionStore sessionStore;

        public EndSessionHandler(ICurrentUser currentUser,
            UserManager<AppUser> userManager,
            IRecitationSessionStore sessionStore)
        {
            this.currentUser = currentUser;
            this.userManager = userManager;
            this.sessionStore = sessionStore;
        }

        public async Task<RequestResult<string>> Handle(EndSessionCommand command)
        {
            var userId = currentUser.UserId;
            if (userId == null)
            {
                return RequestResult<string>.Failure(
                    "",
                    "المستخدم غير مسجل الدخول.",
                    ErrorCode.Unauthorized);
            }
            var user = await userManager.FindByIdAsync(userId);
            if (user == null || user.IsDeleted)
            {
                return RequestResult<string>.Failure(
                    "",
                    "لم يتم العثور على المستخدم.",
                    ErrorCode.NotFound);
            }

            var session = await sessionStore.GetAsync(command.SessionId);
            if (session is null)
            {
                return RequestResult<string>.Failure(
                    "",
                    "الجلسة غير موجودة.",
                    ErrorCode.NotFound);
            }
            await sessionStore.RemoveAsync(command.SessionId);

            return RequestResult<string>.Success(
            "",
            "تم الانتهاء من الجلسة بنجاح.");
        }
    }
}
