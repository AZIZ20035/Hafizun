using Hafizun.Domain.Entities;

namespace Hafizun.Common.Contracts
{
    public interface IJwtService
    {
        public string GenerateAccessToken(AppUser user, bool rememberMe);
        public void GenerateRefreshToken();
    }
}
