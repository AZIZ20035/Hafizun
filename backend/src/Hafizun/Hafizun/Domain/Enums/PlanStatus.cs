namespace Hafizun.Domain.Enums
{
    public enum PlanStatus
    {
        Draft,
        Active,
        Completed,
        Cancelled,

        /// <summary>
        /// Plan was automatically closed after 3 consecutive missed memorization session deadlines.
        /// No new sessions may be started. Manual re-activation is future work.
        /// </summary>
        Closed
    }
}
