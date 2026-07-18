using Hafizun.Domain.Entities;

namespace Hafizun.Common.Contracts
{
    public interface IEmailConfirmationService
    {
        Task SendConfirmationEmailAsync(AppUser user, CancellationToken cancellationToken = default);
    }
}
