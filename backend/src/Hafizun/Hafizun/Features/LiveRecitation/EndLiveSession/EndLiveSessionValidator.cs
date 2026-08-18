using FluentValidation;

namespace Hafizun.Features.LiveRecitation.EndLiveSession
{
	public class EndLiveSessionValidator : AbstractValidator<EndLiveSessionCommand>
	{
		public EndLiveSessionValidator()
		{
			RuleFor(x => x.SessionId)
				.NotEmpty()
				.WithMessage("رقم الجلسة مطلوب.");

			RuleFor(x => x.DurationSeconds)
				.GreaterThanOrEqualTo(0)
				.When(x => x.DurationSeconds.HasValue)
				.WithMessage("مدة الجلسة يجب أن تكون أكبر من أو تساوي الصفر.");
		}
	}
}
