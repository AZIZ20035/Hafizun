using Hafizun.Common.Models;
using MediatR;

namespace Hafizun.Features.Recitation.StartSession
{
	public class StartSessionCommand : IRequest<RequestResult<StartSessionResponse>>
	{
		public int SurahNumber { get; set; }
		public int StartAyah { get; set; }
		public int EndAyah { get; set; }
	}
}
