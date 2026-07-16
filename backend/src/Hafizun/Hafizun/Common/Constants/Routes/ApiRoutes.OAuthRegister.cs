namespace Hafizun.Common.Constants.Routes
{
	public static partial class ApiRoutes
	{
		public static class OAuthRegister
		{
			public const string Base = BaseApi + "/google";
			public const string register = Base + "/register";
			public const string login = Base + "/login";
			public const string registerCallback = register + "/callback";
			public const string loginCallback = login + "/callback";
			public const string exchange = Base + "/exchange";

		}
	}
}
