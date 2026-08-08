namespace Hafizun.Features.Profile.CompleteOnboarding
{
    public class CompleteOnboardingCommand
    {
        /// <summary>
        /// Tour to mark complete: "dashboard" or "planWizard".
        /// Skip and finish both use this endpoint.
        /// </summary>
        public string TourKind { get; set; } = string.Empty;
    }
}
