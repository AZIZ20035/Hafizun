using FluentValidation;

namespace Hafizun.Features.LiveRecitation.StartLiveSession
{
	public class StartLiveSessionValidator : AbstractValidator<StartLiveSessionCommand>
	{
		private static readonly string[] ValidTaskTypes =
			["NewMemorization", "NearReview", "FarReview"];

		public StartLiveSessionValidator()
		{
			RuleFor(x => x.TaskId)
				.NotEmpty()
				.WithMessage("معرف المهمة مطلوب.");

			RuleFor(x => x.TaskType)
				.NotEmpty()
				.WithMessage("نوع المهمة مطلوب.")
				.Must(t => ValidTaskTypes.Contains(t))
				.WithMessage("نوع المهمة يجب أن يكون NewMemorization أو NearReview أو FarReview.");
		}
	}
}
