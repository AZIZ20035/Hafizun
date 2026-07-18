namespace Hafizun.Features.Authentication.Login
{
    public class LoginResponse
    {
        public string AccessToken { get; init; }
        public string RefreshToken { get; set; }
    }
}
