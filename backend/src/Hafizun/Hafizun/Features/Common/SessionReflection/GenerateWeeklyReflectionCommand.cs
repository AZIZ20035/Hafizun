using Hafizun.Common.Models;
using MediatR;

namespace Hafizun.Features.Common.WeeklyReflection
{
	public enum ReflectionType
	{
		Session,
		Revision,
		Tarteel
	}

	public class GenerateWeeklyReflectionCommand
		: IRequest<RequestResult<GenerateWeeklyReflectionResponse>>
	{
		public ReflectionType Type { get; init; } = ReflectionType.Session;
		public double Accuracy { get; init; }
		public double PreviousAccuracy { get; init; }
		public int SessionsCount { get; init; }
		public int? StartAyah { get; init; }
		public int? EndAyah { get; init; }
		public int? LastReadAyah { get; init; }
		public string? LastReadSurahName { get; init; }
		public List<SessionSurahTarget> TargetRanges { get; init; } = [];
		public string RevisionTime { get; init; } = string.Empty;
		public string BestPracticeTime { get; init; } = string.Empty;
		public List<SessionDetailEntry> SessionDetails { get; init; } = [];
		public List<string> SessionSurahs { get; init; } = [];
		public List<UserMistakeEntry> UserMistakes { get; init; } = [];
	}

	public class UserMistakeEntry
	{
		public string SurahName { get; init; } = string.Empty;
		public int AyahNumber { get; init; }
		public string Description { get; init; } = string.Empty;
	}

	public class SessionDetailEntry
	{
		public DateTime TimeOfDay { get; init; }
		public double Accuracy { get; init; }
		public string Type { get; set; }
	}

	public class SessionSurahTarget
	{
		public int SurahNumber { get; init; }
		public string SurahName { get; init; } = string.Empty;
		public int StartAyah { get; init; }
		public int EndAyah { get; init; }
	}
}
