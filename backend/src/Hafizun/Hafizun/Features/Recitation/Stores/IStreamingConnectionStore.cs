namespace Hafizun.Features.Recitation.Stores
{
	public interface IStreamingConnectionStore
	{
		Task AddAsync(string connectionId, string sessionId);

		Task<string?> GetSessionIdAsync(string connectionId);

		Task RemoveAsync(string connectionId);

		Task RemoveBySessionIdAsync(string sessionId);
	}
}
