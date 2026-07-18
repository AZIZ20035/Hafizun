namespace Hafizun.Common.options
{
    public class EmailSettings
    {
        public const string SectionName = "EmailSettings";
        public string Host { get; set; } = string.Empty;
        public int Port { get; set; } = 587;
        public bool EnableSsl { get; set; } = true;
        public string Username { get; set; } = string.Empty;
        public string Password { get; set; } = string.Empty;
        public string FromEmail { get; set; } = string.Empty;
        public string FromName { get; set; } = "Hafizun";
        public string AppBaseUrl { get; set; } = string.Empty;
        /// <summary>Frontend origin used in confirmation email links (e.g. http://localhost:4200).</summary>
        public string FrontendBaseUrl { get; set; } = string.Empty;
    }
}
