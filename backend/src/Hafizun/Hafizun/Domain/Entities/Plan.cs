using Hafizun.Domain.Enums;

namespace Hafizun.Domain.Entities
{

    public class Plan
    {
        public Guid Id { get; set; }

        public string UserId { get; set; } = string.Empty;

        public string PlanName { get; set; } = string.Empty;

        public List<Day> MemorizationSessionDays { get; set; } = new();

        public int PagesCountPerSession { get; set; }

        #region Memorization
        public List<int> MemorizationSurahIds { get; set; } = new();

        public List<int> MemorizationJuzNumbers { get; set; } = new();

        public List<int> MemorizationPageNumbers { get; set; } = new();

        #endregion

        #region Review
        public List<int> ReviewSurahIds { get; set; } = new();

        public List<int> ReviewJuzNumbers { get; set; } = new();

        public List<int> ReviewPageNumbers { get; set; } = new();

        #endregion
        public PlanStatus Status { get; set; } = PlanStatus.Active;

        public DateTime CreatedAt { get; set; }
        public DateTime NextGenerationDate { get; set; }
        public DateTime UpdatedAt { get; set; }
        public bool IsDeleted { get; set; }
        public DateTime? DeletedAt { get; set; }

        public AppUser User { get; set; } = null!;
        public ICollection<PlanMemorizationSession> MemorizationSessions { get; set; } = new List<PlanMemorizationSession>();
        public ICollection<PlanReviewTask> ReviewTasks { get; set; } = new List<PlanReviewTask>();
        public ICollection<Report> Reports { get; set; } = new List<Report>();
    }

}
