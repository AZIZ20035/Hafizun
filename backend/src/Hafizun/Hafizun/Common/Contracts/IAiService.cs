using System.Threading;
using System.Threading.Tasks;

namespace Hafizun.Common.Contracts
{
    public interface IAiService
    {
        Task<string> GenerateAsync(
            string prompt,
            string? systemPrompt = null,
            int maxTokens = 300,
            CancellationToken cancellationToken = default);
    }
}
