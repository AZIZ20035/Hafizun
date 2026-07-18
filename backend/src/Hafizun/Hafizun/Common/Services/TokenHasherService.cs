using Hafizun.Common.Contracts;
using System.Security.Cryptography;
using System.Text;

namespace Hafizun.Common.Services
{
    public sealed class TokenHasherService : ITokenHasherService
    {
        public string Hash(string token)
        {
            var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(token));
            return Convert.ToHexString(bytes);
        }
    }
}
