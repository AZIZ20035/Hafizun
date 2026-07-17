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
				var juzs = await context.Juzs.Take(2).ToListAsync();
				var surahs = await context.Surahs.Take(2).ToListAsync();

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
