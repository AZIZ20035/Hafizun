using Hafizun.Features.FreeRecitation.SessionStore;
using Hafizun.Features.Recitation.Asr;
using Microsoft.AspNetCore.Session;

namespace Hafizun.Features.Recitation.Services
{
    public class RecitationStreamingService : IRecitationStreamingService
    {
        private readonly IRecitationSessionStore sessionStore;
        private readonly IPythonAsrClientFactory factory;

        public RecitationStreamingService(IRecitationSessionStore sessionStore,
            IPythonAsrClientFactory factory)
        {
            this.sessionStore = sessionStore;
            this.factory = factory;
        }
        public async Task SendAudioChunkAsync(string sessionId, ReadOnlyMemory<byte> audio, CancellationToken cancellationToken = default)
        {
            try
            {
                var session = await sessionStore.GetAsync(sessionId);
                if (session is null)
                    throw new InvalidOperationException($"Session with ID {sessionId} not found.");
                if (session.AsrClient is null)
                    throw new InvalidOperationException("Streaming has not started.");
                await session.AsrClient.SendPcmAsync(audio, cancellationToken);
            }
            catch (Exception ex)
            {
                Console.WriteLine(ex);
                throw;
            }
        }

        public async Task StartStreamingAsync(string sessionId, CancellationToken cancellationToken = default)
        {
            try
            {
                var session = await sessionStore.GetAsync(sessionId);
                if (session is null)
                    throw new InvalidOperationException($"Session with ID {sessionId} not found.");

                if (session.AsrClient is not null)
                    return;

                Console.WriteLine("Creating Python Client");

                var client = factory.Create();

                Console.WriteLine("Connecting...");

                await client.ConnectAndHandshakeAsync(cancellationToken);

                Console.WriteLine("Handshake completed");

                session.AsrClient = client;

                Console.WriteLine("Client stored");
                session.AsrSessionId = client.SessionId;
                await sessionStore.UpdateAsync(session);
            }
            catch (Exception ex)
            {
                Console.WriteLine(ex);
                throw;
            }
        }

        public async Task StopStreamingAsync(string sessionId, CancellationToken cancellationToken = default)
        {
            var session = await sessionStore.GetAsync(sessionId);

            if (session is null)
                return;

            if (session.AsrClient is null)
                return;

            await session.AsrClient.StopAsync(cancellationToken);
            await session.AsrClient.CloseAsync();
            await session.AsrClient.DisposeAsync();
            session.AsrClient = null;
            session.AsrSessionId = null;
            await sessionStore.UpdateAsync(session);
        }
    }
}
