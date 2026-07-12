using Microsoft.AspNetCore.Identity;

namespace Hafizun.Common.Models
{
    public class AppUser : IdentityUser
    {
        public string FullName { get; set; }
    }
}
