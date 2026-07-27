using FluentValidation;

namespace Hafizun.Features.Quran.GetJuzSurahs
{
	public class GetJuzSurahsValidator : AbstractValidator<GetJuzSurahsQuery>
	{
		public GetJuzSurahsValidator()
		{
			RuleFor(x => x.JuzNumber)
				.InclusiveBetween(1, 30)
				.WithMessage("رقم الجزء يجب أن يكون بين 1 و 30.");
		}
	}
}
