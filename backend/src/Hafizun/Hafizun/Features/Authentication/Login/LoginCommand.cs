namespace Hafizun.Features.Authentication.Login
{
    public class LoginCommand
    {
        public string Email { get; init; }
        public string Password { get; init; }
        public bool RememberMe { get; set; }
    }
}
