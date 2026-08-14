using Hafizun.Domain.Enums;

namespace Hafizun.Domain.Entities
{
    public class PlanMemorizationSession
    {
        public Guid Id { get; set; }

        public Guid PlanId { get; set; }

        public int OrderIndex { get; set; }

        public List<int> Pages { get; set; } = new();

        public PlanItemStatus Status { get; set; } = PlanItemStatus.Locked;

        /// <summary>
        /// UTC timestamp when this session was made Available. Set when unlocking.
        /// Null for sessions still Locked.
        /// </summary>
        public DateTime? AvailableAt { get; set; }

        /// <summary>
        /// UTC deadline for this session. Set to the next selected memorization day
        /// (strictly after the current Egypt local date) when the session becomes Available,
        /// after a successful completion unlocks the next session, or after a missed/failed attempt
        /// reschedules the same session. Null for Locked sessions.
        /// Legacy rows migrated with null until they are first activated.
        /// </summary>
        public DateTime? ExpireAt { get; set; }

        /// <summary>
        /// Distinguishes between an initial memorization attempt and a retry/recovery window.
        ///
        /// true  — First attempt for this session.  Recitation can only be started on the
        ///         Egypt local calendar date of <see cref="ExpireAt"/>.  Before that day the
        ///         user may view session details and Mutashabihat but NOT start live recitation.
        ///
        /// false — Retry or recovery window (session failed ≥1 accuracy check, or a missed
        ///         deadline was detected by the expiry job).  Recitation can start anytime
        ///         within AvailableAt ≤ now ≤ ExpireAt.
        ///
        /// Lifecycle rules:
        ///   - Created Available (first session): true.
        ///   - Created Locked (subsequent sessions): false (safe default; cannot be started while Locked).
        ///   - When a successful session unlocks the next Locked one: true.
        ///   - After low-accuracy result or expiry job reschedule: false (and must STAY false for
        ///     that session — never resets to true after a retry).
        ///
        /// Legacy rows (existing sessions without this field): default false so they remain
        /// startable during AvailableAt..ExpireAt when schedule fields exist.
        /// </summary>
        public bool IsFirstAttemptWindow { get; set; }

        public DateTime? CompletedAt { get; set; }
        public bool IsDeleted { get; set; }
        public DateTime? DeletedAt { get; set; }

        public Plan Plan { get; set; } = null!;
    }
}