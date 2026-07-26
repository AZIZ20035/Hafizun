using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Features.FreeRecitation.Models;
using Hafizun.Features.FreeRecitation.SessionStore;
using Hafizun.Features.Quran.GetSurahs;
using Hafizun.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using static Hafizun.Common.Constants.Routes.ApiRoutes;

namespace Hafizun.Features.Recitation.StartSession
{
    public class StartSessionHandler
    {
        private readonly QuranDbContext context;
        private readonly IRecitationSessionStore sessionStore;
        private readonly ICurrentUser currentUser;
        private readonly UserManager<AppUser> userManager;

        public StartSessionHandler(QuranDbContext context,
            IRecitationSessionStore sessionStore,
            ICurrentUser currentUser,
            UserManager<AppUser> userManager)
        {
            this.context = context;
            this.sessionStore = sessionStore;
            this.currentUser = currentUser;
            this.userManager = userManager;
        }

        public async Task<RequestResult<StartSessionResponse>> Handle(StartSessionCommand command)
        {
            var userId = currentUser.UserId;
            if (userId == null)
            {
                return RequestResult<StartSessionResponse>.Failure(
                    default,
                    "المستخدم غير مسجل الدخول.",
                    ErrorCode.Unauthorized);
            }
            var user = await userManager.FindByIdAsync(userId);
            if (user == null || user.IsDeleted)
            {
                return RequestResult<StartSessionResponse>.Failure(
                    default,
                    "لم يتم العثور على المستخدم.",
                    ErrorCode.NotFound);
            }


            // Query words from QuranDbContext.
            var words = await context.Words
                .AsNoTracking()
                .Where(x =>
                    x.Surah == command.SurahNumber &&
                    x.Ayah >= command.StartAyah &&
                    x.Ayah <= command.EndAyah)
                .OrderBy(x => x.Ayah)
                .ThenBy(x => x.WordNumber)
                .ToListAsync();

            // Flatten words into SessionWord list.
            var sessionWords = words
                .Select((word, index) => new SessionWord
                {
                    GlobalIndex = index,
                    SurahNumber = word.Surah,
                    AyahNumber = word.Ayah,
                    WordNumber = word.WordNumber,
                    Text = word.Text
                })
                .ToList();


            // Create SessionState.
            var sessionId = Guid.NewGuid().ToString();
            var session = new SessionState
            {
                SessionId = sessionId,
                Cursor = 0,
                ExpectedWords = sessionWords,
                LastTranscript = string.Empty,
            };

            // Initialize all WordStatuses to Hidden.
            foreach (var word in session.ExpectedWords)
            {
                session.WordStatuses[word.GlobalIndex] = WordStatus.Hidden;
            }

            // Store SessionState in MemoryRecitationSessionStore.
            await sessionStore.CreateAsync(session);


            return RequestResult<StartSessionResponse>.Success(
                    new StartSessionResponse
                    {
                        SessionId = session.SessionId,
                        StartedAt = DateTime.UtcNow,
                    },
                    "تم بدا الجلسة بنجاح.");
        }
    }
}
