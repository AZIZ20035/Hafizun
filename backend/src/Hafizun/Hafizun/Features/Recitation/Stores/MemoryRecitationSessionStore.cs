using Hafizun.Features.FreeRecitation.Models;
using System.Collections.Concurrent;
using static System.Collections.Specialized.BitVector32;

namespace Hafizun.Features.FreeRecitation.SessionStore
{
    public class MemoryRecitationSessionStore : IRecitationSessionStore
    {
        private readonly ConcurrentDictionary<string, SessionState> _sessions = new();
        public Task CreateAsync(SessionState session)
        {
            _sessions[session.SessionId] = session;
            return Task.CompletedTask;
        }

        public Task<SessionState?> GetAsync(string sessionId)
        {
            _sessions.TryGetValue(sessionId, out var session);
            return Task.FromResult(session);
        }

        public Task RemoveAsync(string sessionId)
        {
            _sessions.TryRemove(sessionId, out _);
            return Task.CompletedTask;
        }

        public Task UpdateAsync(SessionState session)
        {
            _sessions[session.SessionId] = session;
            return Task.CompletedTask;
        }
    }
}
