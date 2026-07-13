using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Models;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace Hafizun.Features.CheckHealth
{
	public class CheckHealthEndpoint : IEndpoint 
	{
		public void MapEndpoint(IEndpointRouteBuilder app)
		{
			app.MapGet(ApiRoutes.CheckHealth.Get, async ()=>
			{
				return Results.Ok(EndpointResponse<string>.Success("Healthy", "The service is running smoothly."));
			});
		}
	}
}
