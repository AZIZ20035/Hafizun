namespace Hafizun.Common.Contracts
{
    public interface ICurrentUser
    {
        public string? UserId { get; }
        public string? Email { get; }
        public string? UserName { get; }
    }
}
