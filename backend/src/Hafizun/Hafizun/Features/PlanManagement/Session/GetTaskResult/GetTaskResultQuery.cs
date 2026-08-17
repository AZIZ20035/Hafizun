using Hafizun.Common.Models;
using MediatR;
using System;

namespace Hafizun.Features.PlanManagement.Session.GetTaskResult
{
	public class GetTaskResultQuery : IRequest<RequestResult<GetTaskResultResponse>>
	{
		public Guid TaskId { get; set; }
		public string? TaskType { get; set; }
		public string UserId { get; set; } = string.Empty;
	}
}
