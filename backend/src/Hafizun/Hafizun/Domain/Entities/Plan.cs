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

        /// <summary>
        /// Tracks consecutive missed memorization session deadlines.
        /// Default: 0. Decremented by 1 on each missed deadline. Incremented by 1 (toward 0, never positive)
        /// on a successfully completed session (AccuracyPercentage >= 90).
        /// A failed accuracy attempt does not change this balance.
        /// When balance reaches -3, the plan status becomes Closed automatically.
        /// Range: [-3, 0].
        /// </summary>
        public int ConsecutiveAbsenceBalance { get; set; } = 0;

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
