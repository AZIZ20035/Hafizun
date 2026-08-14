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

        public DateTime? CompletedAt { get; set; }
        public bool IsDeleted { get; set; }
        public DateTime? DeletedAt { get; set; }

        public Plan Plan { get; set; } = null!;
    }
}