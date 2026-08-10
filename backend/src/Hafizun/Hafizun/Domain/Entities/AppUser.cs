using Microsoft.AspNetCore.Identity;

namespace Hafizun.Domain.Entities
{
    public class AppUser : IdentityUser
    {
        public string FullName { get; set; }
        public string? ProfileImg { get; set; }
        public DateTime CreatedAt { get; set; }
        public bool IsDeleted { get; set; }
        public DateTime? DeletedAt { get; set; }

        /// <summary>True after the user finishes or skips the dashboard coachmark tour.</summary>
        public bool HasCompletedDashboardOnboarding { get; set; }

        public DateTime? DashboardOnboardingCompletedAt { get; set; }

        /// <summary>True after the user finishes or skips the plan-wizard coachmark tour.</summary>
        public bool HasCompletedPlanWizardTour { get; set; }

        public DateTime? PlanWizardTourCompletedAt { get; set; }

        /// <summary>Plan the app currently works on for this user. Null until the user selects one.</summary>
        public Guid? CurrentPlanId { get; set; }

        // Relationships
        public ICollection<RefreshToken> RefreshTokens { get; set; } = new List<RefreshToken>();
    }
}
