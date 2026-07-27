using System.Collections.Concurrent;

namespace Hafizun.Features.Recitation.Stores
{
    public class MemoryStreamingConnectionStore : IStreamingConnectionStore
    {
        private readonly ConcurrentDictionary<string, string> _connections = new();

        public Task AddAsync(string connectionId, string sessionId)
        {
            _connections[connectionId] = sessionId;
            return Task.CompletedTask;
        }

        public Task<string?> GetSessionIdAsync(string connectionId)
        {
            if (_connections.TryGetValue(connectionId, out var sessionId))
            {
                return Task.FromResult<string?>(sessionId);
            }

            return Task.FromResult<string?>(null);
        }

        public Task RemoveAsync(string connectionId)
        {
            _connections.TryRemove(connectionId, out _);
            return Task.CompletedTask;
        }
    }
}
