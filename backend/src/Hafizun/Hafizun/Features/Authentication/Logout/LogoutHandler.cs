using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Persistence;

namespace Hafizun.Features.Authentication.Logout
{
    public class LogoutHandler
    {
        private readonly IRefreshTokenService refreshToken;
        private readonly ICurrentUser currentUser;
        private readonly AppDbContext context;

        public LogoutHandler(IRefreshTokenService refreshToken,
            ICurrentUser currentUser,
            AppDbContext context)
        {
            this.refreshToken = refreshToken;
            this.currentUser = currentUser;
            this.context = context;
        }


        public async Task<RequestResult<string>> Handle()
        {
            var userId = currentUser.UserId;
            if(userId == null)
            {
                return RequestResult<string>.Failure(
                    default,
                    "لم يتم التحقق من هوية المستخدم.",
                    ErrorCode.Unauthorized);
            }

            await refreshToken.RevokeAllUserTokensAsync(userId);
            await context.SaveChangesAsync();
            return RequestResult<string>.Success(default, "تم تسجيل الخروج بنجاح.");
        }
    }
}
