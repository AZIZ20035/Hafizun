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

        public DateTime? CompletedAt { get; set; }

        public Plan Plan { get; set; } = null!;
    }
}