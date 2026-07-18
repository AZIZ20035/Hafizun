namespace Hafizun.Features.Authentication.Refresh
{
    public sealed class RefreshResponse
    {
        public string AccessToken { get; init; }
        public string RefreshToken { get; init; }
    }
}
