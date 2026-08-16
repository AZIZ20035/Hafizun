using Hafizun.Features.Common.WeeklyReflection;
using System.Collections.Generic;
using System.Text;

namespace Hafizun.Features.PlanManagement.Plan.GetReflectionReport
{
    /// <summary>
    /// Builds the Arabic system + user prompt pair sent to <see cref="Hafizun.Common.Contracts.IAiService"/>
    /// for the weekly plan report. Reuses <see cref="SessionDetailEntry"/> and
    /// <see cref="UserMistakeEntry"/> from the common session-reflection feature.
    /// </summary>
    internal static class WeeklyReportPromptBuilder
    {
        public static (string SystemPrompt, string UserPrompt) Build(WeeklyReportData data)
        {
            var system = BuildSystemPrompt();
            var user   = BuildUserPrompt(data);
            return (system, user);
        }

        // ── System prompt ────────────────────────────────────────────────────────

        private static string BuildSystemPrompt() =>
            "أنت مساعد ذكي متخصص في متابعة حفظ ومراجعة القرآن الكريم.\n" +
            "مهمتك هي تحليل بيانات المستخدم خلال هذا الأسبوع وإنشاء تقرير أسبوعي شخصي باللغة العربية الفصحى.\n\n" +
            "اعتمد فقط على البيانات المقدمة لك.\n" +
            "لا تخترع أي معلومات أو إحصائيات أو سور أو آيات أو نسب أداء غير موجودة في البيانات.\n" +
            "إذا كانت المعلومات غير كافية لاستنتاج معين، قُل ذلك بشكل طبيعي.\n\n" +
            "يجب أن يكون ردك بصيغة JSON فقط يطابق هذا الهيكل تماماً، والقيم باللغة العربية:\n" +
            "{\n" +
            "  \"summary\": \"ملخص أسبوعي من 3 إلى 4 أسطر.\",\n" +
            "  \"bestPracticeTimeRecommendation\": \"أفضل وقت للممارسة مع تفسير مختصر.\",\n" +
            "  \"strengths\": \"أهم نقاط القوة أو التحسن.\",\n" +
            "  \"focusAreas\": \"أهم المواضع التي تحتاج إلى التركيز.\",\n" +
            "  \"nextWeekAdvice\": \"نصيحة عملية للأسبوع القادم.\"\n" +
            "}\n\n" +
            "لا تستخدم Markdown.\n" +
            "لا تضف أي نص خارج هيكل JSON.\n" +
            "أعد JSON فقط.";

        // ── User prompt ──────────────────────────────────────────────────────────

        private static string BuildUserPrompt(WeeklyReportData data)
        {
            var sb = new StringBuilder();

            sb.AppendLine("بيانات أداء المستخدم خلال هذا الأسبوع:");
            sb.AppendLine();

            sb.AppendLine($"عدد الجلسات: {data.SessionsCount}");
            sb.AppendLine();

           
            sb.AppendLine();

            sb.AppendLine(data.BestPracticeTime is { Length: > 0 }
                ? $"أفضل وقت للممارسة: {data.BestPracticeTime}"
                : "أفضل وقت للممارسة: غير محدد");
            sb.AppendLine();

            sb.AppendLine("تفاصيل الجلسات:");
            if (data.SessionDetails.Count == 0)
            {
                sb.AppendLine("لا توجد جلسات مسجلة هذا الأسبوع.");
            }
            else
            {
                var arabicOrdinals = new[]
                {
                    "الأولى","الثانية","الثالثة","الرابعة","الخامسة",
                    "السادسة","السابعة","الثامنة","التاسعة","العاشرة"
                };

                for (int i = 0; i < data.SessionDetails.Count; i++)
                {
                    var d     = data.SessionDetails[i];
                    var label = i < arabicOrdinals.Length
                        ? $"الجلسة {arabicOrdinals[i]}"
                        : $"الجلسة {i + 1}";

                    sb.AppendLine($"{label}:");
                    sb.AppendLine($"  - الوقت: {d.TimeOfDay:yyyy-MM-dd HH:mm}");
                    sb.AppendLine($"  - الدقة: {d.Accuracy:F1}%");
                    sb.AppendLine($"  - النوع: {d.Type:F1}%");
				}
            }
            sb.AppendLine();

            sb.AppendLine("السور التي تمت مراجعتها:");
            if (data.SessionSurahs.Count == 0)
                sb.AppendLine("لا توجد سور مسجلة هذا الأسبوع.");
            else
                foreach (var surah in data.SessionSurahs)
                    sb.AppendLine($"- {surah}");
            sb.AppendLine();

            sb.AppendLine("الأخطاء التي حدثت خلال الأسبوع:");
            if (data.UserMistakes.Count == 0)
                sb.AppendLine("لا توجد أخطاء مسجلة هذا الأسبوع.");
            else
                foreach (var m in data.UserMistakes)
                    sb.AppendLine($"- {m.SurahName} - الآية {m.AyahNumber}: {m.Description}");

            return sb.ToString();
        }
    }

    // ── Data bag passed to the builder ───────────────────────────────────────────

    /// <summary>
    /// Aggregated week data assembled from the database before calling the AI service.
    /// </summary>
    internal sealed class WeeklyReportData
    {
        public int SessionsCount { get; init; }


        /// <summary>
        /// Sourced from the last session-level <c>Report.BestPracticeTimeRecommendation</c>.
        /// Null when no previous reports exist for this plan.
        /// </summary>
        public string? BestPracticeTime { get; init; }

        public List<SessionDetailEntry> SessionDetails { get; init; } = [];

        public List<string> SessionSurahs { get; init; } = [];

        public List<UserMistakeEntry> UserMistakes { get; init; } = [];
    }
}
