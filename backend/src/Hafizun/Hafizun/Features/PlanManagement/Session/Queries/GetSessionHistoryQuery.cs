using System;
using Hafizun.Common.Models;
using Hafizun.Domain.Enums;
using MediatR;

namespace Hafizun.Features.PlanManagement.Session.Queries
{
    public class GetSessionHistoryQuery : IRequest<RequestResult<PagedResponse<SessionHistoryDto>>>
    {
        public Guid PlanId { get; init; }
        public DateFilter DateFilter { get; init; }
        public int PageNumber { get; init; } = 1;
        public int PageSize { get; init; } = 10;
    }
}
