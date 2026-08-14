using Hafizun.Domain.Enums;

namespace Hafizun.Common.Services
{
    /// <summary>
    /// Centralised Egypt Standard Time date-handling for the memorization scheduling feature.
    ///
    /// Policy decisions documented here:
    /// - All stored timestamps are UTC.
    /// - "Local date" means the date in Egypt Standard Time (UTC+2 / UTC+3 DST, IANA "Africa/Cairo").
    ///   On Windows the TZ ID is "Egypt Standard Time".
    /// - The expiry clock-time is 23:59:59.999 Egypt local time on the target date, converted to UTC.
    ///   This means users have until end-of-day Egypt time to complete the session on the deadline day.
    /// - "Strictly after" means the next matching weekday whose *Egypt local calendar date* is strictly
    ///   later than the given reference date.  The reference date itself is never chosen even if it
    ///   matches a selected day.
    /// </summary>
    public static class EgyptDateTimeHelper
    {
        private static readonly TimeZoneInfo EgyptTimeZone =
            TimeZoneInfo.FindSystemTimeZoneById("Egypt Standard Time");

        /// <summary>Returns the current date in Egypt local time.</summary>
        public static DateOnly NowEgyptDate()
        {
            var localNow = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, EgyptTimeZone);
            return DateOnly.FromDateTime(localNow);
        }

        /// <summary>Converts a UTC DateTime to the Egypt local-time date portion.</summary>
        public static DateOnly ToEgyptDate(DateTime utcDateTime)
        {
            var local = TimeZoneInfo.ConvertTimeFromUtc(utcDateTime, EgyptTimeZone);
            return DateOnly.FromDateTime(local);
        }

        /// <summary>
        /// Converts a <see cref="Day"/> enum value to the corresponding <see cref="DayOfWeek"/>.
        /// The Day enum uses Saturday = 0 (Arabic week ordering).
        /// </summary>
        public static DayOfWeek ToDayOfWeek(Day day) => day switch
        {
            Day.Saturday  => DayOfWeek.Saturday,
            Day.Sunday    => DayOfWeek.Sunday,
            Day.Monday    => DayOfWeek.Monday,
            Day.Tuesday   => DayOfWeek.Tuesday,
            Day.Wednesday => DayOfWeek.Wednesday,
            Day.Thursday  => DayOfWeek.Thursday,
            Day.Friday    => DayOfWeek.Friday,
            _             => throw new ArgumentOutOfRangeException(nameof(day), day, null)
        };

        /// <summary>
        /// Returns the UTC end-of-day timestamp (23:59:59.999 Egypt local time) for the given Egypt local date.
        /// This is the authoritative expiry timestamp stored in <c>ExpireAt</c>.
        /// </summary>
        public static DateTime EndOfDayEgyptUtc(DateOnly egyptDate)
        {
            // 23:59:59.999 Egypt local time
            var localEndOfDay = new DateTime(
                egyptDate.Year, egyptDate.Month, egyptDate.Day,
                23, 59, 59, 999,
                DateTimeKind.Unspecified);

            return TimeZoneInfo.ConvertTimeToUtc(localEndOfDay, EgyptTimeZone);
        }

        /// <summary>
        /// Returns the next Egypt-local calendar date whose day of week is one of the
        /// <paramref name="selectedDays"/>, starting STRICTLY AFTER <paramref name="afterDate"/>.
        /// The <paramref name="afterDate"/> itself is never returned even if it matches.
        /// </summary>
        /// <param name="afterDate">Reference Egypt local date. The result is always after this date.</param>
        /// <param name="selectedDays">The user-selected memorization days.</param>
        /// <returns>The next matching Egypt local date.</returns>
        /// <exception cref="InvalidOperationException">Thrown if <paramref name="selectedDays"/> is empty.</exception>
        public static DateOnly NextSelectedDayAfter(DateOnly afterDate, IReadOnlyList<Day> selectedDays)
        {
            if (selectedDays == null || selectedDays.Count == 0)
                throw new InvalidOperationException("Cannot calculate next session day: no memorization days are selected.");

            var targetDays = selectedDays
                .Select(ToDayOfWeek)
                .ToHashSet();

            // Scan forward from afterDate + 1 day
            var candidate = afterDate.AddDays(1);

            // At most 7 days are needed — every week has at least one matching day
            for (int i = 0; i < 7; i++)
            {
                if (targetDays.Contains(candidate.DayOfWeek))
                    return candidate;

                candidate = candidate.AddDays(1);
            }

            // Should never reach here if selectedDays is non-empty
            throw new InvalidOperationException("Could not find a next selected memorization day within 7 days.");
        }

        /// <summary>
        /// Calculates the UTC <c>ExpireAt</c> timestamp for a session that should expire on
        /// the next selected memorization day strictly after <paramref name="afterDate"/>.
        /// </summary>
        public static DateTime ComputeExpireAtUtc(DateOnly afterDate, IReadOnlyList<Day> selectedDays)
        {
            var nextDay = NextSelectedDayAfter(afterDate, selectedDays);
            return EndOfDayEgyptUtc(nextDay);
        }

        /// <summary>
        /// Returns the current UTC time as a stable "now" for availability timestamps.
        /// </summary>
        public static DateTime UtcNow() => DateTime.UtcNow;
    }
}
