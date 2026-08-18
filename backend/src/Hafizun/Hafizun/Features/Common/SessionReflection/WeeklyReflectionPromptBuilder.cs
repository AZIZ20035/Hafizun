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
هذه الجلسة هي جلسة ترتيل حر، وليست جلسة حفظ أو مراجعة، لذا ركّز تقييمك على جودة التلاوة، السور المقروءة، نطاق الآيات المحددة لكل سورة، وآخر موضع وصل إليه المستخدم، والأخطاء الواردة فيها.
قواعد صارمة يجب الالتزام بها:
- لا تتوقع أو تقترح أي وقت لبدء الخطة أو أفضل وقت للجلسة، فهذه الجلسة لا تتعلق بجدول زمني.
- لا تذكر أي عبارة تُشير إلى أن هذه أول جلسة أو بداية للمستخدم، سواء بشكل صريح مثل 'هذه أول جلسة لك' أو بشكل ضمني مثل 'بداية جيدة' أو 'خطوة أولى' أو ما شابهها.
- لا تستنتج أي شيء عن تاريخ المستخدم أو مستواه العام من البيانات المقدمة، فهي بيانات جلسة واحدة فقط.
- اعتمد فقط على البيانات المُعطاة، ولا تُضِف أي افتراضات أو توقعات غير مبنية على معلومات فعلية.
- ضع في اعتبارك مدى إتمام المستخدم للآيات والسور المقررة وفقاً لآخر موضع وسورة وصل إليها.
يجب أن يكون ردك بصيغة JSON فقط، ويحتوي على المفاتيح التالية باللغة الإنجليزية، ولكن القيم يجب أن تكون باللغة العربية:
{
  ""summary"": ""ملخص تشجيعي لجلسة التلاوة بناءً على الدقة، السور والآيات المقروءة ومدى إتمامها."",
  ""focusAreas"": ""السور أو الآيات والمواضع التي تحتاج إلى عناية أكبر في التلاوة بناءً على الأخطاء المرصودة."",
  ""nextSessionAdvice"": ""نصيحة عملية لتحسين جودة التلاوة في الجلسة القادمة وإكمال المقدار المحدد.""
}
لا تقم بإضافة أي نصوص أخرى خارج هيكل JSON."
				: @"أنت مساعد ذكي متخصص في تحفيظ وتقييم أداء حفظ ومراجعة القرآن الكريم.
ضع في اعتبارك نطاق السور والآيات المقرر للجلسة وآخر موضع وسورة وصل إليها المستخدم لتقييم إتمام الحفظ أو المراجعة بجانب الدقة والأخطاء.
يجب أن يكون ردك بصيغة JSON فقط، ويحتوي على المفاتيح التالية باللغة الإنجليزية، ولكن القيم يجب أن تكون باللغة العربية:
{
  ""summary"": ""ملخص تشجيعي وتحليلي لأداء المستخدم بناءً على الدقة، عدد الجلسات، والسور والآيات المقروءة ومدى إتمامها."",
  ""bestPracticeTimeRecommendation"": ""توصية بأفضل وقت للمراجعة بناءً على البيانات المقدمة."",
  ""focusAreas"": ""المناطق والآيات التي تحتاج إلى تركيز أكبر (مثل السور والآيات الضعيفة أو التي توقف عندها المستخدم قبل إنهاء الورد)."",
  ""nextSessionAdvice"": ""نصيحة عملية للجلسة القادمة لتحسين الأداء وتجنب الأخطاء وإتمام السور والآيات المقررة.""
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

			// ── Target Surahs and Ayah ranges ──
			if (command.TargetRanges.Count > 1)
			{
				userPromptBuilder.AppendLine("- السور والآيات المقررة للجلسة (تتضمن أكثر من سورة):");
				foreach (var target in command.TargetRanges)
				{
					userPromptBuilder.AppendLine($"  * سورة {target.SurahName}: من الآية {target.StartAyah} إلى الآية {target.EndAyah}");
				}
			}
			else if (command.TargetRanges.Count == 1)
			{
				var target = command.TargetRanges[0];
				userPromptBuilder.AppendLine($"- السورة والآيات المقررة للجلسة: سورة {target.SurahName} (من الآية {target.StartAyah} إلى الآية {target.EndAyah})");
			}
			else if (command.StartAyah.HasValue && command.EndAyah.HasValue && command.StartAyah > 0 && command.EndAyah > 0)
			{
				userPromptBuilder.AppendLine($"- نطاق الآيات المقرر للجلسة: من الآية {command.StartAyah} إلى الآية {command.EndAyah}");
			}

			// ── Last Read Position & Completion Status ──
			if (command.LastReadAyah.HasValue && command.LastReadAyah > 0)
			{
				if (command.TargetRanges.Count > 1)
				{
					var lastTarget = command.TargetRanges.Last();
					string lastSurah = !string.IsNullOrWhiteSpace(command.LastReadSurahName)
						? command.LastReadSurahName
						: lastTarget.SurahName;

					userPromptBuilder.AppendLine($"- آخر موضع قرأه المستخدم: سورة {lastSurah} (الآية {command.LastReadAyah})");

					bool isLastSurah = string.Equals(lastSurah, lastTarget.SurahName, StringComparison.OrdinalIgnoreCase)
					                   || string.Equals(lastSurah.Replace("سورة ", "").Trim(), lastTarget.SurahName.Replace("سورة ", "").Trim(), StringComparison.OrdinalIgnoreCase);

					if (isLastSurah && command.LastReadAyah >= lastTarget.EndAyah)
					{
						userPromptBuilder.AppendLine("  * حالة الإتمام: أتم المستخدم تلاوة كامل السور والآيات المقررة للجلسة بنجاح.");
					}
					else if (isLastSurah)
					{
						userPromptBuilder.AppendLine($"  * حالة الإتمام: وصل المستخدم إلى السورة الأخيرة المقررة ({lastTarget.SurahName}) وتوقف عند الآية {command.LastReadAyah} من أصل {lastTarget.EndAyah} آية.");
					}
					else
					{
						userPromptBuilder.AppendLine($"  * حالة الإتمام: توقف المستخدم عند سورة {lastSurah} الآية {command.LastReadAyah} ولم يستكمل باقي السور المقررة (الورد ينتهي بسورة {lastTarget.SurahName} الآية {lastTarget.EndAyah}).");
					}
				}
				else if (command.TargetRanges.Count == 1)
				{
					var target = command.TargetRanges[0];
					string lastSurah = !string.IsNullOrWhiteSpace(command.LastReadSurahName) ? command.LastReadSurahName : target.SurahName;
					userPromptBuilder.AppendLine($"- آخر موضع قرأه المستخدم: سورة {lastSurah} (الآية {command.LastReadAyah})");

					if (command.LastReadAyah >= target.EndAyah)
					{
						userPromptBuilder.AppendLine("  * حالة الإتمام: أتم المستخدم تلاوة كامل الآيات المقررة للجلسة بنجاح.");
					}
					else
					{
						userPromptBuilder.AppendLine($"  * حالة الإتمام: توقف المستخدم عند الآية {command.LastReadAyah} من أصل {target.EndAyah} آيات مقررة.");
					}
				}
				else
				{
					userPromptBuilder.AppendLine($"- آخر آية قرأها المستخدم: الآية {command.LastReadAyah}");
					if (command.EndAyah.HasValue && command.EndAyah > 0)
					{
						if (command.LastReadAyah >= command.EndAyah)
						{
							userPromptBuilder.AppendLine("  * حالة الإتمام: أتم المستخدم تلاوة كامل الآيات المقررة للجلسة.");
						}
						else
						{
							userPromptBuilder.AppendLine($"  * حالة الإتمام: توقف المستخدم عند الآية {command.LastReadAyah} من أصل {command.EndAyah} آيات مقررة.");
						}
					}
				}
			}
			else
			{
				userPromptBuilder.AppendLine("- حالة القراءة: لم تُسجل تلاوة لأي آية بنجاح في هذه الجلسة.");
			}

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

			if (command.SessionSurahs.Any() && !command.TargetRanges.Any())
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
