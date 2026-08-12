using FluentValidation;

namespace Hafizun.Features.PlanManagement.PlanReviewTask.GetMistakesByTaskId
{
	public class GetReviewTaskMistakesValidator
		: AbstractValidator<GetReviewTaskMistakesQuery>
	{
		public GetReviewTaskMistakesValidator()
		{
			RuleFor(q => q.ReviewTaskId)
				.NotEmpty()
				.WithMessage("معرف مهمة المراجعة مطلوب.");

			RuleFor(q => q.UserId)
				.NotEmpty()
				.WithMessage("معرف المستخدم مطلوب.");
		}
	}
}
