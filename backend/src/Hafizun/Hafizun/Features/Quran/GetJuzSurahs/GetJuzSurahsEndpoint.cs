using Hafizun.Common.Constants.Routes;
using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;

namespace Hafizun.Features.Quran.GetJuzSurahs
{
	public class GetJuzSurahsEndpoint : IEndpoint
	{
		public void MapEndpoint(IEndpointRouteBuilder app)
		{
			app.MapGet(ApiRoutes.Quran.GetJuzSurahs, async (
				int juzNumber,
				GetJuzSurahsHandler handler,
				FluentValidation.IValidator<GetJuzSurahsQuery> validator) =>
			{
				var query = new GetJuzSurahsQuery { JuzNumber = juzNumber };

				var validationResult = await validator.ValidateAsync(query);
				if (!validationResult.IsValid)
				{
					var errors = string.Join(" ",
						validationResult.Errors.Select(e => e.ErrorMessage));

					return Results.BadRequest(
						EndpointResponse<string>.Failure(
							"",
							errors,
							ErrorCode.BadRequest));
				}

				RequestResult<List<GetJuzSurahsResponse>> res = await handler.Handle(query);
				if (!res.IsSuccess)
				{
					if (res.ErrorCode == ErrorCode.Unauthorized)
					{
						return Results.Json(
							EndpointResponse<List<GetJuzSurahsResponse>>.Failure(
								res.Data, res.message, res.ErrorCode),
							statusCode: StatusCodes.Status401Unauthorized);
					}
					else if (res.ErrorCode == ErrorCode.NotFound)
					{
						return Results.NotFound(
							EndpointResponse<List<GetJuzSurahsResponse>>.Failure(
								res.Data, res.message, res.ErrorCode));
					}
					else
					{
						return Results.BadRequest(
							EndpointResponse<List<GetJuzSurahsResponse>>.Failure(
								res.Data, res.message, res.ErrorCode));
					}
				}

				return Results.Ok(
					EndpointResponse<List<GetJuzSurahsResponse>>.Success(
						res.Data, res.message));
			}).RequireAuthorization()
			.WithTags("Quran");
		}
	}
}
