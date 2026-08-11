using Hafizun.Common.Models;
using MediatR;
using System;

namespace Hafizun.Features.PlanManagement.Plan.GetReflectionReport
{
    public sealed record GetReflectionReportQuery(Guid PlanId, string UserId)
        : IRequest<RequestResult<ReflectionReportResponse>>;
}
