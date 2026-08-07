namespace Hafizun.Features.Profile.ViewProfile
{
    public class ViewProfileResponse
    {
        public string FullName { get; set; }
        public string UserName { get; set; }
        public string Email { get; set; }
        public string? PhoneNumber { get; set; }
        public DateTime JoinedAt { get; set; }
        public string? ProfileImageUrl { get; set; }
        public bool HasCompletedDashboardOnboarding { get; set; }
        public bool HasCompletedPlanWizardTour { get; set; }
        public Guid? CurrentPlanId { get; set; }
    }
}
