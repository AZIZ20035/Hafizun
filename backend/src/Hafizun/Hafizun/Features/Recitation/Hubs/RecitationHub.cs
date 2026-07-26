using Microsoft.AspNetCore.SignalR;
namespace Hafizun.Features.Recitation.Hubs
{
    public class RecitationHub : Hub
    {
        public async Task JoinSession(string sessionId)
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, sessionId);
        }

        public async Task LeaveSession(string sessionId)
        {
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, sessionId);
        }

        public override async Task OnDisconnectedAsync(Exception? exception)
        {
            // هنستخدمها بعدين لتنظيف الـ Session أو الـ Connections
            await base.OnDisconnectedAsync(exception);
        }
    }
}
