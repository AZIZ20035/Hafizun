namespace Hafizun.Features.Authentication.ConfirmEmail
{
    public class ConfirmEmailCommand
    {
        public string UserId { get; init; } = string.Empty;
        public string Token { get; init; } = string.Empty;
    }
}
