using Hafizun.Common.Contracts;
using Hafizun.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.Quran.GetMetadata
{
	public class GetMetadataEndpoint : IEndpoint
	{
		public void MapEndpoint(IEndpointRouteBuilder app)
		{
			app.MapGet("api/quran/metadata", async (QuranDbContext context) =>
			{
				var juzs = await context.Juzs.ToListAsync();
				var surahs = await context.Surahs.ToListAsync();

				return Results.Ok(new
				{
					Juzs = juzs,
					Surahs = surahs
				});
			})
			.WithTags("Quran")
			.AllowAnonymous();
		}
	}
}
