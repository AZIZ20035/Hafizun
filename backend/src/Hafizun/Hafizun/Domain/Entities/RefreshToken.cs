namespace Hafizun.Domain.Entities
{
    public sealed class RefreshToken
    {
        public Guid Id { get; set; }
        public string TokenHash { get; set; }
        public DateTime CreatedOn { get; set; }
        public DateTime ExpiresOn { get; set; }
        public DateTime? RevokedOn { get; set; }
        public string UserId { get; set; }
        public AppUser User { get; set; }
        public bool IsExpired => DateTime.Now >= ExpiresOn;
        public bool IsRevoked => RevokedOn is not null;
        public bool IsActive => !IsExpired && !IsRevoked;
    }
}
