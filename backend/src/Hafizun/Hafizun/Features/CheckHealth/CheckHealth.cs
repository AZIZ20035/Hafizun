using Hafizun.Common.Models;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace Hafizun.Features.CheckHealth
{
	[Route("api/[controller]")]
	[ApiController]
	public class CheckHealth : ControllerBase
	{
		[HttpGet]
		public IActionResult Get()
		{
			return Ok(EndpointResponse<string>.Success("Healthy", "The service is running smoothly."));
		}
	}
}
