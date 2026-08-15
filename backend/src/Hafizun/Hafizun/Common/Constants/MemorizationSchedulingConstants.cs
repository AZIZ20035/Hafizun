namespace Hafizun.Common.Constants
{
    /// <summary>
    /// Named constants governing the memorization session scheduling business rules.
    /// Do not scatter magic numbers across handlers; reference these constants.
    /// </summary>
    public static class MemorizationSchedulingConstants
    {
        /// <summary>
        /// Minimum accuracy percentage required for a memorization session to be considered passed.
        /// A session with AccuracyPercentage &lt; PassThreshold is treated as a failed attempt;
        /// the session remains Available and its ExpireAt is rescheduled.
        /// </summary>
        public const double PassThreshold = 90.0;

        /// <summary>
        /// The absence balance value at which a plan is automatically Closed.
        /// Balance starts at 0 and decrements by 1 for each missed deadline.
        /// Once it reaches this value, the plan becomes Closed immediately.
        /// </summary>
        public const int ClosureAbsenceBalance = -3;
    }
}
