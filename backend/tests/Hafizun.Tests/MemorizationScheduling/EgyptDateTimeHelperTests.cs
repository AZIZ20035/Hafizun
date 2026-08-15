using FluentAssertions;
using Hafizun.Common.Services;
using Hafizun.Domain.Enums;

namespace Hafizun.Tests.MemorizationScheduling;

/// <summary>
/// Tests for <see cref="EgyptDateTimeHelper"/> scheduling logic.
///
/// All tests use fixed reference dates to verify the "strictly after" rule
/// and the correct mapping of <see cref="Day"/> enum to <see cref="DayOfWeek"/>.
/// </summary>
public class EgyptDateTimeHelperTests
{
    // ── Day enum mapping ─────────────────────────────────────────────────────

    [Theory]
    [InlineData(Day.Saturday, DayOfWeek.Saturday)]
    [InlineData(Day.Sunday, DayOfWeek.Sunday)]
    [InlineData(Day.Monday, DayOfWeek.Monday)]
    [InlineData(Day.Tuesday, DayOfWeek.Tuesday)]
    [InlineData(Day.Wednesday, DayOfWeek.Wednesday)]
    [InlineData(Day.Thursday, DayOfWeek.Thursday)]
    [InlineData(Day.Friday, DayOfWeek.Friday)]
    public void ToDayOfWeek_MapsCorrectly(Day day, DayOfWeek expected)
    {
        EgyptDateTimeHelper.ToDayOfWeek(day).Should().Be(expected);
    }

    // ── NextSelectedDayAfter — strictly-after rule ───────────────────────────

    [Fact]
    public void NextSelectedDayAfter_SaturdayCreation_MondayThursdayRhythm_ReturnsMonday()
    {
        // Plan created on Saturday.
        // Selected days: Monday and Thursday.
        // Strictly after Saturday => next Monday.
        var saturday = new DateOnly(2026, 8, 15); // a Saturday
        var selectedDays = new List<Day> { Day.Monday, Day.Thursday };

        var result = EgyptDateTimeHelper.NextSelectedDayAfter(saturday, selectedDays);

        result.DayOfWeek.Should().Be(DayOfWeek.Monday);
        result.Should().Be(new DateOnly(2026, 8, 17)); // Monday 2026-08-17
    }

    [Fact]
    public void NextSelectedDayAfter_MondayCreation_MondayThursdayRhythm_ReturnsThursday()
    {
        // Plan created ON Monday.
        // Selected days: Monday and Thursday.
        // "Do not choose today's day." Strictly after Monday => Thursday.
        var monday = new DateOnly(2026, 8, 17); // a Monday
        var selectedDays = new List<Day> { Day.Monday, Day.Thursday };

        var result = EgyptDateTimeHelper.NextSelectedDayAfter(monday, selectedDays);

        result.DayOfWeek.Should().Be(DayOfWeek.Thursday);
        result.Should().Be(new DateOnly(2026, 8, 20)); // Thursday 2026-08-20
    }

    [Fact]
    public void NextSelectedDayAfter_ThursdayCreation_MondayThursdayRhythm_ReturnsNextMonday()
    {
        // Plan created ON Thursday.
        // Selected days: Monday and Thursday.
        // "Do not choose today's day." Strictly after Thursday => next Monday.
        var thursday = new DateOnly(2026, 8, 20); // a Thursday
        var selectedDays = new List<Day> { Day.Monday, Day.Thursday };

        var result = EgyptDateTimeHelper.NextSelectedDayAfter(thursday, selectedDays);

        result.DayOfWeek.Should().Be(DayOfWeek.Monday);
        result.Should().Be(new DateOnly(2026, 8, 24)); // Monday 2026-08-24
    }

    [Fact]
    public void NextSelectedDayAfter_OnlyOneSelectedDay_AlwaysAdvancesOneWeek()
    {
        // Selected day: Friday only.
        // Reference date: Friday. Must return NEXT Friday (7 days later).
        var friday = new DateOnly(2026, 8, 21); // a Friday
        var selectedDays = new List<Day> { Day.Friday };

        var result = EgyptDateTimeHelper.NextSelectedDayAfter(friday, selectedDays);

        result.DayOfWeek.Should().Be(DayOfWeek.Friday);
        result.Should().Be(friday.AddDays(7));
    }

    [Fact]
    public void NextSelectedDayAfter_MultipleDays_PicksClosest()
    {
        // Selected days: Wednesday, Friday, Sunday.
        // Reference: Monday 2026-08-17.
        // Strictly after Monday: Tuesday=no, Wednesday=yes => returns Wednesday.
        var monday = new DateOnly(2026, 8, 17);
        var selectedDays = new List<Day> { Day.Wednesday, Day.Friday, Day.Sunday };

        var result = EgyptDateTimeHelper.NextSelectedDayAfter(monday, selectedDays);

        result.DayOfWeek.Should().Be(DayOfWeek.Wednesday);
        result.Should().Be(new DateOnly(2026, 8, 19)); // Wednesday 2026-08-19
    }

    [Fact]
    public void NextSelectedDayAfter_EmptySelectedDays_Throws()
    {
        var anyDate = new DateOnly(2026, 8, 17);
        var emptyDays = new List<Day>();

        var action = () => EgyptDateTimeHelper.NextSelectedDayAfter(anyDate, emptyDays);

        action.Should().Throw<InvalidOperationException>();
    }

    // ── EndOfDayEgyptUtc ─────────────────────────────────────────────────────

    [Fact]
    public void EndOfDayEgyptUtc_ProducesExpectedUtcTimestamp()
    {
        // Egypt Standard Time is UTC+2 (no DST change — Africa/Cairo is UTC+2 year-round).
        // 23:59:59.999 Egypt = 21:59:59.999 UTC on the same calendar date.
        var egyptDate = new DateOnly(2026, 8, 17); // Monday

        var result = EgyptDateTimeHelper.EndOfDayEgyptUtc(egyptDate);

        result.Kind.Should().Be(DateTimeKind.Utc);
        result.Hour.Should().Be(21);
        result.Minute.Should().Be(59);
        result.Second.Should().Be(59);
        // Date may be same or previous UTC day depending on offset
        // For Egypt UTC+2, end of Aug 17 Egypt = 21:59 UTC on Aug 17.
        result.Date.Should().Be(new DateTime(2026, 8, 17));
    }

    // ── ComputeExpireAtUtc ───────────────────────────────────────────────────

    [Fact]
    public void ComputeExpireAtUtc_Saturday_Monday_Thursday_ReturnsNextMondayEndOfDay()
    {
        var saturday = new DateOnly(2026, 8, 15);
        var selectedDays = new List<Day> { Day.Monday, Day.Thursday };

        var result = EgyptDateTimeHelper.ComputeExpireAtUtc(saturday, selectedDays);

        // Next Monday after Saturday = 2026-08-17, end of day Egypt (21:59 UTC)
        result.Kind.Should().Be(DateTimeKind.Utc);
        result.Day.Should().Be(17); // August 17 UTC
        result.Hour.Should().Be(21);
    }

    [Fact]
    public void ComputeExpireAtUtc_MissedMonday_MovesToThursday()
    {
        // Missed deadline was Monday 2026-08-17.
        // Next selected day strictly after Monday = Thursday 2026-08-20.
        var monday = new DateOnly(2026, 8, 17);
        var selectedDays = new List<Day> { Day.Monday, Day.Thursday };

        var result = EgyptDateTimeHelper.ComputeExpireAtUtc(monday, selectedDays);

        result.Day.Should().Be(20); // Thursday August 20 UTC-aligned
        result.Hour.Should().Be(21);
    }

    [Fact]
    public void ComputeExpireAtUtc_MissedThursday_MovesToFollowingMonday()
    {
        // Missed deadline was Thursday 2026-08-20.
        // Next selected day strictly after Thursday = Monday 2026-08-24.
        var thursday = new DateOnly(2026, 8, 20);
        var selectedDays = new List<Day> { Day.Monday, Day.Thursday };

        var result = EgyptDateTimeHelper.ComputeExpireAtUtc(thursday, selectedDays);

        result.Day.Should().Be(24); // Monday August 24 UTC-aligned
    }

    // ── ToEgyptDate ──────────────────────────────────────────────────────────

    [Fact]
    public void ToEgyptDate_ConvertsUtcToEgyptLocalDate()
    {
        // UTC 22:00 on August 17 = 00:00 August 18 in Egypt (UTC+2).
        var utcTime = new DateTime(2026, 8, 17, 22, 0, 0, DateTimeKind.Utc);

        var result = EgyptDateTimeHelper.ToEgyptDate(utcTime);

        result.Should().Be(new DateOnly(2026, 8, 18));
    }

    [Fact]
    public void ToEgyptDate_BeforeMidnightEgypt_ReturnsSameDate()
    {
        // UTC 20:00 on August 17 = 22:00 August 17 in Egypt (UTC+2). Still Aug 17.
        var utcTime = new DateTime(2026, 8, 17, 20, 0, 0, DateTimeKind.Utc);

        var result = EgyptDateTimeHelper.ToEgyptDate(utcTime);

        result.Should().Be(new DateOnly(2026, 8, 17));
    }
}
