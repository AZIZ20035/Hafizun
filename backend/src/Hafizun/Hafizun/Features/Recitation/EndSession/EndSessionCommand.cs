using Hafizun.Common.Models;
using MediatR;

namespace Hafizun.Features.Recitation.EndSession
{
	public class EndSessionCommand : IRequest<RequestResult<string>>
	{
		public string SessionId { get; set; }
	}
}
