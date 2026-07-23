namespace Hafizun.Features.Profile.EditProfile
{
    public class EditProfileResponse
    {
        public string FullName { get; set; }
        public string UserName { get; set; }
        public string? PhoneNumber { get; set; }
        public string? ProfileImageUrl { get; set; }
        public DateTime JoinedAt { get; set; }
    }
}
