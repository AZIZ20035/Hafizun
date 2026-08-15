using Hafizun.Domain.Enums;

namespace Hafizun.Features.PlanManagement.PlanMemorizationSession.GetByPlanId
{
    /// <summary>
    /// DTO representing a single memorization session for the plan-details view.
    ///
    /// Scheduling fields added (2026-08-14):
    ///   availableAt / expireAt  — UTC timestamps. Null for Locked sessions or legacy rows.
    ///   isFirstAttemptWindow    — true = session start is restricted to the ExpireAt Egypt
    ///                             local calendar day; false = retry window, start anytime in
    ///                             AvailableAt..ExpireAt.
    /// </summary>
    public class GetPlanMemorizationSessionsResponse
    {
        public Guid SessionId { get; init; }

        public int OrderIndex { get; init; }

        public List<int> Pages { get; init; } = new();

        public PlanItemStatus Status { get; init; }

        /// <summary>UTC timestamp when this session became Available. Null for Locked/legacy sessions.</summary>
        public DateTime? AvailableAt { get; init; }

        /// <summary>UTC deadline for this session. Null for Locked/legacy sessions.</summary>
        public DateTime? ExpireAt { get; init; }

        /// <summary>
        /// true  = initial attempt; recitation restricted to the ExpireAt Egypt local day.
        /// false = retry/recovery window; recitation allowed in AvailableAt..ExpireAt.
        /// </summary>
        public bool IsFirstAttemptWindow { get; init; }

        public DateTime? CompletedAt { get; init; }
    }
}
