using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Common.Services;
using Hafizun.Domain.Entities;
using Hafizun.Features.Profile.ViewProfile;
using Hafizun.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.Quran.GetSurahs
{
    public class GetSurahsHandler
    {
        private readonly QuranDbContext context;
        private readonly ICurrentUser current;
        private readonly UserManager<AppUser> userManager;

        public GetSurahsHandler(QuranDbContext context,
            ICurrentUser current,
            UserManager<AppUser> userManager)
        {
            this.context = context;
            this.current = current;
            this.userManager = userManager;
        }

        public async Task<RequestResult<List<GetSurahsResponse>>> Handle()
        {
            var userId = current.UserId;
            if (userId == null)
            {
                return RequestResult<List<GetSurahsResponse>>.Failure(
                    default,
                    "المستخدم غير مسجل الدخول.",
                    ErrorCode.Unauthorized);
            }
            var user = await userManager.FindByIdAsync(userId);
            if (user == null || user.IsDeleted)
            {
                return RequestResult<List<GetSurahsResponse>>.Failure(
                    default,
                    "لم يتم العثور على المستخدم.",
                    ErrorCode.NotFound);
            }
            var surahs = await context.Surahs
                .AsNoTracking()
                .OrderBy(s => s.Id)
                .Select(s => new GetSurahsResponse
                {
                    Number = s.Id,
                    ArabicName = s.NameArabic,
                    TotalAyahs = s.VersesCount
                })
                .ToListAsync();
            return RequestResult<List<GetSurahsResponse>>.Success(
                surahs,
                "تم استرجاع السور بنجاح.");
        }
    }
}
