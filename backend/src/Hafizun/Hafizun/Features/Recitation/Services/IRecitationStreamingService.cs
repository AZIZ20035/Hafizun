namespace Hafizun.Features.Recitation.Services
{
    public interface IRecitationStreamingService
    {
        Task StartStreamingAsync(
        string sessionId,
        CancellationToken cancellationToken = default);

        Task SendAudioChunkAsync(
            string sessionId,
            ReadOnlyMemory<byte> audio,
            CancellationToken cancellationToken = default);

        Task StopStreamingAsync(
            string sessionId,
            CancellationToken cancellationToken = default);
    }
}
