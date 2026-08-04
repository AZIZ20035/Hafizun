using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Hafizun.Features.Quran.GetSurahs;
using Hafizun.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.Quran.GetAyahs
{
    public class GetAyahsHandler
    {
        private readonly ICurrentUser currentUser;
        private readonly UserManager<AppUser> userManager;
        private readonly QuranDbContext context;

        public GetAyahsHandler(ICurrentUser currentUser,
            UserManager<AppUser> userManager,
            QuranDbContext context)
        {
            this.currentUser = currentUser;
            this.userManager = userManager;
            this.context = context;
        }

        public async Task<RequestResult<List<GetAyahsResponse>>> Handle(GetAyahsQuery query)
        {
            var userId = currentUser.UserId;
            if (userId == null)
            {
                return RequestResult<List<GetAyahsResponse>>.Failure(
                    default,
                    "المستخدم غير مسجل الدخول.",
                    ErrorCode.Unauthorized);
            }
            var user = await userManager.FindByIdAsync(userId);
            if (user == null || user.IsDeleted)
            {
                return RequestResult<List<GetAyahsResponse>>.Failure(
                    default,
                    "لم يتم العثور على المستخدم.",
                    ErrorCode.NotFound);
            }

            var words = await context.Words
                .AsNoTracking()
                .Where(w =>
                    w.Surah == query.SurahNumber &&
                    w.Ayah >= query.StartAyah &&
                    w.Ayah <= query.EndAyah)
                .OrderBy(w => w.Ayah)
                .ThenBy(w => w.WordNumber)
                .ToListAsync();

            var lastAyahNumber = words.LastOrDefault()?.Ayah;
            if (query.StartAyah <= 0 || query.StartAyah > lastAyahNumber ||
                query.EndAyah <= 0 || query.EndAyah > lastAyahNumber)
            {
                return RequestResult<List<GetAyahsResponse>>.Failure(
                    default,
                    "رقم الآية غير صحيح.",
                    ErrorCode.BadRequest);
            }

            return RequestResult<List<GetAyahsResponse>>.Success(
                words
                    .GroupBy(w => w.Ayah)
                    .Select(g => new GetAyahsResponse
                    {
                        AyahNumber = g.Key,
                        Words = g.Select(w => new WordResponse
                        {
                            WordNumber = w.WordNumber,
                            Text = w.Text,
                        }).ToList()
                    }).ToList(),
                "تم استرجاع الآيات بنجاح.");
        }
    }
}
