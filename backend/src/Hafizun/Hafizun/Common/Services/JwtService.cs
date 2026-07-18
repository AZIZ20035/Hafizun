using Hafizun.Common.Contracts;
using Hafizun.Common.Options;
using Hafizun.Domain.Entities;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;

namespace Hafizun.Common.Services
{
    public class JwtService : IJwtService
    {
        private readonly JwtOptions jwtOptions;
		private readonly IMemoryCache _cache;

		public JwtService(IOptions<JwtOptions> options,IMemoryCache memoryCache)
        {
            jwtOptions = options.Value;
            _cache = memoryCache;
        }

        public string GenerateAccessToken(AppUser user)
        {
            // Prepare claims
            var claims = new List<Claim>()
            {
                new Claim(ClaimTypes.NameIdentifier, user.Id),
                new Claim(ClaimTypes.Name, user.UserName),
                new Claim(ClaimTypes.Email, user.Email),
                new Claim("FullName", user.FullName)
            };

            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtOptions.Key));
            
            var credentials = new SigningCredentials(
                key,
                SecurityAlgorithms.HmacSha256);

            var expires = DateTime.UtcNow.AddMinutes(jwtOptions.AccessTokenLifetimeInMinutes);

            var token = new JwtSecurityToken(
                issuer: jwtOptions.Issuer,
                audience: jwtOptions.Audience,
                claims: claims,
                expires: expires,
                signingCredentials: credentials);

            return new JwtSecurityTokenHandler().WriteToken(token);
        }

		public string GenerateExchangeCode(string token)
		{
			var code = Guid.NewGuid().ToString("N");

			_cache.Set(
				code,
				token,
				TimeSpan.FromMinutes(2));

			return code;
		}

		public string GenerateRefreshToken()
        {
            var randomBytes = RandomNumberGenerator.GetBytes(64);
            return Convert.ToBase64String(randomBytes);
        }

        public bool TryRedeemExchangeCode(string code, out string token)
		{
			if (_cache.TryGetValue(code, out token))
			{
				_cache.Remove(code); 
				return true;
			}

			token = null!;
			return false;
		}
	}
}
