using Hafizun.Domain.Enums;

namespace Hafizun.Common.Contracts
{
    /// <summary>
    /// Abstraction for Egypt Standard Time date/time operations used by the
    /// memorization scheduling feature.  All methods operate in UTC and return
    /// UTC-normalised results; "Egypt local date" means the date portion in
    /// Egypt Standard Time (UTC+2, IANA "Africa/Cairo").
    /// </summary>
    public interface IEgyptDateTimeHelper
    {
        /// <summary>Returns the current date in Egypt local time.</summary>
        DateOnly NowEgyptDate();

        /// <summary>Converts a UTC <see cref="DateTime"/> to the Egypt local-time date portion.</summary>
        DateOnly ToEgyptDate(DateTime utcDateTime);

        /// <summary>
        /// Returns the UTC end-of-day timestamp (23:59:59.999 Egypt local time)
        /// for the given Egypt local date.
        /// </summary>
        DateTime EndOfDayEgyptUtc(DateOnly egyptDate);

        /// <summary>
        /// Returns the next Egypt-local calendar date whose day of week is one of the
        /// <paramref name="selectedDays"/>, starting STRICTLY AFTER <paramref name="afterDate"/>.
        /// </summary>
        DateOnly NextSelectedDayAfter(DateOnly afterDate, IReadOnlyList<Day> selectedDays);

        /// <summary>
        /// Calculates the UTC ExpireAt timestamp for a session that should expire on
        /// the next selected memorization day strictly after <paramref name="afterDate"/>.
        /// </summary>
        DateTime ComputeExpireAtUtc(DateOnly afterDate, IReadOnlyList<Day> selectedDays);

        /// <summary>Returns the current UTC time as a stable "now" for availability timestamps.</summary>
        DateTime UtcNow();
    }
}
