namespace Hafizun.Common.Contracts
{
    public interface IRefreshTokenService
    {
        Task RevokeAllUserTokensAsync(string userId);
    }
}
