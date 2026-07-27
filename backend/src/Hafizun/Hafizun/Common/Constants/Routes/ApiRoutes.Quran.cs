namespace Hafizun.Common.Constants.Routes
{
    public static partial class ApiRoutes
    {
        public static class Quran
        {
            public const string Base = BaseApi + "/quran";
            public const string GetSurahs = Base + "/surahs";
            public const string GetAyahs = GetSurahs + "/{surahNumber:int}/ayahs";
            public const string GetJuzSurahs = Base + "/juz/{juzNumber:int}/surahs";
        }
    }
}
