using System;

namespace Hafizun.Common.Contracts
{
	public interface IOtpService
	{
		string GenerateExchangeCode(string token);
		bool TryRedeemExchangeCode(string code, out string token);
	}
}