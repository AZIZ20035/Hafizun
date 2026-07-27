namespace Hafizun.Features.Quran.GetJuzSurahs
{
	public class GetJuzSurahsResponse
	{
		public int Number { get; set; }
		public string ArabicName { get; set; } = string.Empty;
		public int TotalAyahs { get; set; }
		public int StartAyah { get; set; }
		public int EndAyah { get; set; }
	}
}
