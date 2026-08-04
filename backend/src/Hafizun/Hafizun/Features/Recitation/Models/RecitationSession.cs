namespace Hafizun.Features.FreeRecitation.Models
{
    public class RecitationSession
    {
        public string SessionId { get; set; }
        public string? UserId { get; set; }
        public int SurahId { get; set; }
        public int StartAyah { get; set; }
        public int EndAyah { get; set; }
        public DateTime StartedAt { get; set; }
        public bool IsActive { get; set; }
    }
}
