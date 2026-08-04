namespace Hafizun.Common.Constants.Routes
{
    public static partial class ApiRoutes
    {
        public static class Recitation
        {
            public const string Base = BaseApi + "/recitation";
            public const string Session = Base + "/session";
            public const string StartSession = Session + "/start";
            public const string EndSession = Session + "/end/{sessionId}";
        }
    }
}
