using Hafizun.Domain.Entities;

namespace Hafizun.Common.Contracts
{
    public interface IJwtService
    {
        public string GenerateAccessToken(AppUser user, bool rememberMe);
        public void GenerateRefreshToken();

        public string GenerateExchangeCode(string token);
        public bool TryRedeemExchangeCode(string code, out string token);


	}
}
