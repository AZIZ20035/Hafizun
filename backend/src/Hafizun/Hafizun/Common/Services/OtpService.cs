using Hafizun.Common.Contracts;
using Microsoft.Extensions.Caching.Memory;
using System;

namespace Hafizun.Common.Services
{
	public class OtpService : IOtpService
	{
		private readonly IMemoryCache _cache;

		public OtpService(IMemoryCache cache)
		{
			_cache = cache;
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

		public bool TryRedeemExchangeCode(string code, out string token)
		{
			if (_cache.TryGetValue(code, out var cachedToken) && cachedToken is string tokenStr)
			{
				token = tokenStr;
				_cache.Remove(code);
				return true;
			}

			token = null!;
			return false;
		}
	}
}