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
		}
	}
}
