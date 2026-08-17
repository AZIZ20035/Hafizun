using System.Text;

namespace Hafizun.Features.Common.WeeklyReflection
{
	public static class WeeklyReflectionPromptBuilder
	{
		public static (string SystemPrompt, string UserPrompt) Build(
			GenerateWeeklyReflectionCommand command)
		{
			var systemPrompt = command.Type == ReflectionType.Tarteel
				? @"أنت مساعد ذكي متخصص في تقييم جلسات تلاوة القرآن الكريم.
هذه الجلسة هي جلسة ترتيل حر، وليست جلسة حفظ أو مراجعة، لذا ركّز تقييمك على جودة التلاوة والسور المقروءة والأخطاء الواردة فيها.
قواعد صارمة يجب الالتزام بها:
- لا تتوقع أو تقترح أي وقت لبدء الخطة أو أفضل وقت للجلسة، فهذه الجلسة لا تتعلق بجدول زمني.
- لا تذكر أي عبارة تُشير إلى أن هذه أول جلسة أو بداية للمستخدم، سواء بشكل صريح مثل 'هذه أول جلسة لك' أو بشكل ضمني مثل 'بداية جيدة' أو 'خطوة أولى' أو ما شابهها.
- لا تستنتج أي شيء عن تاريخ المستخدم أو مستواه العام من البيانات المقدمة، فهي بيانات جلسة واحدة فقط.
- اعتمد فقط على البيانات المُعطاة، ولا تُضِف أي افتراضات أو توقعات غير مبنية على معلومات فعلية.
يجب أن يكون ردك بصيغة JSON فقط، ويحتوي على المفاتيح التالية باللغة الإنجليزية، ولكن القيم يجب أن تكون باللغة العربية:
{
  ""summary"": ""ملخص تشجيعي لجلسة التلاوة بناءً على الدقة والسور المقروءة."",
  ""focusAreas"": ""السور أو المواضع التي تحتاج إلى عناية أكبر في التلاوة بناءً على الأخطاء المرصودة."",
  ""nextSessionAdvice"": ""نصيحة عملية لتحسين جودة التلاوة في الجلسة القادمة.""
}
لا تقم بإضافة أي نصوص أخرى خارج هيكل JSON."
				: @"أنت مساعد ذكي متخصص في تحفيظ وتقييم أداء حفظ القرآن الكريم.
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

			userPromptBuilder.AppendLine($"- الدقة الحالية: {command.Accuracy}%");

			if (command.Type != ReflectionType.Tarteel)
			{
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
