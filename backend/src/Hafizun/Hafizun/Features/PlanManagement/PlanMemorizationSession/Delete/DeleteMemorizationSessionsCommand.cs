using MediatR;
using System;

namespace Hafizun.Features.PlanManagement.PlanMemorizationSession.Delete
{
    public class DeleteMemorizationSessionsCommand : IRequest<int>
    {
        public Guid PlanId { get; init; }
        public string UserId { get; init; } = string.Empty;
    }
}
