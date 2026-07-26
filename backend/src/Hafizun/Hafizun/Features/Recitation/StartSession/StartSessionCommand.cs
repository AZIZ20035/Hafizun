namespace Hafizun.Features.Recitation.StartSession
{
    public class StartSessionCommand
    {
        public int SurahNumber { get; set; }
        public int StartAyah { get; set; }
        public int EndAyah { get; set; }
    }
}
