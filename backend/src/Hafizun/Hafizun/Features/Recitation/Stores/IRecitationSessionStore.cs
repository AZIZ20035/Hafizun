using Hafizun.Features.FreeRecitation.Models;

namespace Hafizun.Features.FreeRecitation.SessionStore
{
    public interface IRecitationSessionStore
    {
        Task CreateAsync(SessionState session);

        Task<SessionState?> GetAsync(string sessionId);

        Task UpdateAsync(SessionState session);

        Task RemoveAsync(string sessionId);
    }
}
