using Hafizun.Domain.Entities;
using System.Security.Claims;

namespace Hafizun.Common.Contracts
{
    public interface IJwtService
    {
        public string GenerateAccessToken(AppUser user);
        public string GenerateRefreshToken();
	}
}
