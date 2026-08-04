using System.Text.Json;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Hafizun.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.Quran.GetJuzSurahs
{
	public class GetJuzSurahsHandler
	{
		private readonly QuranDbContext context;
		private readonly ICurrentUser currentUser;
		private readonly UserManager<AppUser> userManager;

		public GetJuzSurahsHandler(
			QuranDbContext context,
			ICurrentUser currentUser,
			UserManager<AppUser> userManager)
		{
			this.context = context;
			this.currentUser = currentUser;
			this.userManager = userManager;
		}

		public async Task<RequestResult<List<GetJuzSurahsResponse>>> Handle(GetJuzSurahsQuery query)
		{
			var userId = currentUser.UserId;
			if (userId == null)
			{
				return RequestResult<List<GetJuzSurahsResponse>>.Failure(
					default,
					"المستخدم غير مسجل الدخول.",
					ErrorCode.Unauthorized);
			}

			var user = await userManager.FindByIdAsync(userId);
			if (user == null || user.IsDeleted)
			{
				return RequestResult<List<GetJuzSurahsResponse>>.Failure(
					default,
					"لم يتم العثور على المستخدم.",
					ErrorCode.NotFound);
			}

			var juz = await context.Juzs
				.AsNoTracking()
				.FirstOrDefaultAsync(j => j.JuzNumber == query.JuzNumber);

			if (juz is null)
			{
				return RequestResult<List<GetJuzSurahsResponse>>.Failure(
					default,
					"الجزء غير موجود.",
					ErrorCode.NotFound);
			}

			Dictionary<string, string>? verseMapping;
			try
			{
				verseMapping = JsonSerializer.Deserialize<Dictionary<string, string>>(juz.VerseMapping);
			}
			catch (JsonException)
			{
				return RequestResult<List<GetJuzSurahsResponse>>.Failure(
					default,
					"تعذر قراءة بيانات الجزء.",
					ErrorCode.InternalServerError);
			}

			if (verseMapping is null || verseMapping.Count == 0)
			{
				return RequestResult<List<GetJuzSurahsResponse>>.Failure(
					default,
					"لا توجد سور لهذا الجزء.",
					ErrorCode.NotFound);
			}

			var ayahRanges = new Dictionary<int, (int StartAyah, int EndAyah)>();
			foreach (var (surahKey, range) in verseMapping)
			{
				if (!int.TryParse(surahKey, out var surahNumber))
					continue;

				var parts = range.Split('-', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
				if (parts.Length != 2
					|| !int.TryParse(parts[0], out var startAyah)
					|| !int.TryParse(parts[1], out var endAyah))
				{
					continue;
				}

				ayahRanges[surahNumber] = (startAyah, endAyah);
			}

			var surahIds = ayahRanges.Keys.ToList();
			var surahs = await context.Surahs
				.AsNoTracking()
				.Where(s => surahIds.Contains(s.Id))
				.OrderBy(s => s.Id)
				.ToListAsync();

			var response = surahs
				.Select(s =>
				{
					var range = ayahRanges[s.Id];
					return new GetJuzSurahsResponse
					{
						Number = s.Id,
						ArabicName = s.NameArabic,
						TotalAyahs = s.VersesCount,
						StartAyah = range.StartAyah,
						EndAyah = range.EndAyah
					};
				})
				.ToList();

			return RequestResult<List<GetJuzSurahsResponse>>.Success(
				response,
				"تم استرجاع سور الجزء بنجاح.");
		}
	}
}
