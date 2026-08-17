using FluentValidation;

namespace Hafizun.Features.PlanManagement.Session.GetTaskResult
{
	public class GetTaskResultValidator : AbstractValidator<GetTaskResultQuery>
	{
		public GetTaskResultValidator()
		{
			RuleFor(x => x.TaskId)
				.NotEmpty()
				.WithMessage("رقم المهمة مطلوب.");

			RuleFor(x => x.UserId)
				.NotEmpty()
				.WithMessage("المستخدم غير مسجل الدخول.");
		}
	}
}
