namespace Hafizun.Common.Constants.Routes
{
	public static partial class ApiRoutes
	{
		public static class LiveRecitation
		{
			public const string Base = BaseApi + "/live-recitation";
			public const string StartSession = Base + "/session/start";
			public const string EndSession = Base + "/session/end/{sessionId}";
		}
	}
}
