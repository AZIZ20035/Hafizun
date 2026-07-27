using Hafizun.Features.Recitation.Services;
using Hafizun.Features.Recitation.Stores;
using Microsoft.AspNetCore.SignalR;
namespace Hafizun.Features.Recitation.Hubs
{
    public class RecitationHub : Hub
    {
        private readonly IStreamingConnectionStore connectionStore;
        private readonly IRecitationStreamingService streamingService;

        public RecitationHub(IStreamingConnectionStore connectionStore,
            IRecitationStreamingService streamingService)
        {
            this.connectionStore = connectionStore;
            this.streamingService = streamingService;
        }

        public async Task StartStreaming(string sessionId)
        {
            await streamingService.StartStreamingAsync(sessionId);
            await connectionStore.AddAsync(Context.ConnectionId, sessionId);
            await Groups.AddToGroupAsync(Context.ConnectionId, sessionId);
        }

        public async Task SendAudioChunk(byte[] audio)
        {
            try
            {
                Console.WriteLine($"Received audio chunk: {audio.Length} bytes");
                var sessionId = await connectionStore.GetSessionIdAsync(Context.ConnectionId);
                
                if (sessionId == null)
                    throw new HubException("Streaming session not found.");

                await streamingService.SendAudioChunkAsync(sessionId,audio);
            }
            catch (Exception ex)
            {
                Console.WriteLine(ex);
                throw;
            }
        }

        public async Task StopStreaming()
        {
            var sessionId = await connectionStore.GetSessionIdAsync(Context.ConnectionId);

            if (sessionId is null)
            {
                return;
            }

            await streamingService.StopStreamingAsync(sessionId);
            await connectionStore.RemoveAsync(Context.ConnectionId);
            await Groups.RemoveFromGroupAsync(Context.ConnectionId,sessionId);
        }

        public override async Task OnDisconnectedAsync(Exception? exception)
        {
            var sessionId = await connectionStore.GetSessionIdAsync(Context.ConnectionId);
            if (sessionId is not null)
            {
                await streamingService.StopStreamingAsync(sessionId);
                await connectionStore.RemoveAsync(Context.ConnectionId);
            }
            Console.WriteLine("================================");
            Console.WriteLine("SignalR Disconnected");
            Console.WriteLine(exception?.Message);
            Console.WriteLine(exception?.GetType().Name);
            Console.WriteLine(exception?.StackTrace);
            Console.WriteLine("================================");
            await base.OnDisconnectedAsync(exception);
        }
    }
}
