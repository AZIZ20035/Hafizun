using System.Text;

namespace Hafizun.Features.Common.WeeklyReflection
{
	public static class WeeklyReflectionPromptBuilder
	{
		public static (string SystemPrompt, string UserPrompt) Build(
			GenerateWeeklyReflectionCommand command)
		{
			var systemPrompt = @"أنت مساعد ذكي متخصص في تحفيظ وتقييم أداء حفظ القرآن الكريم.
يجب أن يكون ردك بصيغة JSON فقط، ويحتوي على المفاتيح التالية باللغة الإنجليزية، ولكن القيم يجب أن تكون باللغة العربية:
{
  ""summary"": ""ملخص تشجيعي وتحليلي لأداء المستخدم هذا الأسبوع بناءً على الدقة وعدد الجلسات."",
  ""bestPracticeTimeRecommendation"": ""توصية بأفضل وقت للمراجعة بناءً على البيانات المقدمة."",
  ""focusAreas"": ""المناطق التي تحتاج إلى تركيز أكبر (مثل السور الضعيفة والأخطاء الشائعة)."",
  ""nextSessionAdvice"": ""نصيحة عملية للجلسة القادمة لتحسين الأداء وتجنب الأخطاء.""
}
لا تقم بإضافة أي نصوص أخرى خارج هيكل JSON.";

			var userPromptBuilder = new StringBuilder();

			var sessionTypeText = command.Type switch
			{
				ReflectionType.Tarteel => "لجلسة التلاوة الحرة (الترتيل)",
				ReflectionType.Revision => "لجلسة المراجعة",
				_ => "لجلسة الحفظ"
			};
			userPromptBuilder.AppendLine($"إليك بيانات أداء المستخدم {sessionTypeText}:");

			if (command.Type == ReflectionType.Tarteel)
			{
				userPromptBuilder.AppendLine("ملاحظة مهمة: هذه جلسة تلاوة حرة (ترتيل حُر) وليست جلسة حفظ مجدولة أو 'جلسة أولى' في خطة حفظ، فلا تذكر في الرد مصطلحات مثل 'الجلسة الأولى' أو 'في خطتك'.");
			}

			userPromptBuilder.AppendLine($"- الدقة الحالية: {command.Accuracy}%");
			userPromptBuilder.AppendLine($"- الدقة السابقة: {command.PreviousAccuracy}%");
			userPromptBuilder.AppendLine($"- عدد الجلسات: {command.SessionsCount}");
			userPromptBuilder.AppendLine($"- وقت المراجعة: {command.RevisionTime}");

			if (!string.IsNullOrWhiteSpace(command.BestPracticeTime))
			{
				userPromptBuilder.AppendLine($"- أفضل وقت معتاد للمراجعة: {command.BestPracticeTime}");
			}

			if (command.SessionDetails.Any())
			{
				userPromptBuilder.AppendLine("- أوقات الجلسات ودقتها:");
				foreach (var detail in command.SessionDetails)
				{
					userPromptBuilder.AppendLine($"  * {detail.TimeOfDay:yyyy-MM-dd HH:mm}: بدقة {detail.Accuracy}%");
				}
			}

			if (command.SessionSurahs.Any())
			{
				userPromptBuilder.AppendLine($"- السور التي تمت قراءتها في الجلسات: {string.Join(", ", command.SessionSurahs)}");
			}

			if (command.UserMistakes.Any())
			{
				userPromptBuilder.AppendLine("- الأخطاء التي تم ارتكابها:");
				userPromptBuilder.AppendLine(FormatMistakes(command.UserMistakes));
			}

			return (systemPrompt, userPromptBuilder.ToString());
		}

		private static string FormatMistakes(List<UserMistakeEntry> mistakes)
		{
			var sb = new StringBuilder();
			var groupedBySurah = mistakes.GroupBy(m => m.SurahName);
			foreach (var group in groupedBySurah)
			{
				sb.AppendLine($"  * سورة {group.Key}:");
				foreach (var mistake in group)
				{
					sb.AppendLine($"    - آية {mistake.AyahNumber}: {mistake.Description}");
				}
			}
			return sb.ToString();
		}
	}
}
