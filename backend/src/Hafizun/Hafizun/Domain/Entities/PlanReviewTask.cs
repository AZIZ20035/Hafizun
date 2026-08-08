using Hafizun.Domain.Enums;

namespace Hafizun.Domain.Entities
{
    
    public class PlanReviewTask
    {
        public Guid Id { get; set; }
        public Guid PlanId { get; set; }

        public ReviewType ReviewType { get; set; }

       
        public int OrderIndex { get; set; }

        public List<int> Pages { get; set; } = new();

        public PlanItemStatus Status { get; set; } = PlanItemStatus.Locked;
        public DateTime? CompletedAt { get; set; }
        public DateTime? AvailableAt { get; set; }
        public DateTime? ExpireAt { get; set; }
		public DateTime CreatedAt { get; set; }
		public double? Result { get; set; }
		public bool IsDeleted { get; set; }
		public DateTime? DeletedAt { get; set; }
		// Navigation
		public Plan Plan { get; set; } = null!;
    }
}
