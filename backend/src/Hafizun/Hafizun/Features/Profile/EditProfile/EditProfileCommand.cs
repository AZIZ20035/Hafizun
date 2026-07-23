namespace Hafizun.Features.Profile.EditProfile
{
    public class EditProfileCommand
    {
        public string FullName { get; set; }
        public string UserName { get; set; }
        public string? PhoneNumber { get; set; }
        public string? CurrentPassword { get; set; }
        public string? NewPassword { get; set; }
    }
}
