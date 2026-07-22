using Hafizun.Common.Contracts;
using System.Security.Claims;

namespace Hafizun.Common.Services
{
    public class CurrentUser : ICurrentUser
    {
        private readonly IHttpContextAccessor httpContextAccessor;

        public CurrentUser(IHttpContextAccessor httpContextAccessor)
        {
            this.httpContextAccessor = httpContextAccessor;
        }
        public string? UserId => 
            httpContextAccessor.HttpContext?.User.FindFirstValue(ClaimTypes.NameIdentifier);

        public string? Email => 
            httpContextAccessor.HttpContext?.User.FindFirstValue(ClaimTypes.Email);

        public string? UserName =>
            httpContextAccessor.HttpContext?.User.FindFirstValue(ClaimTypes.Name);
    }
}
