namespace Hafizun.Common.Constants.Routes
{
    public static partial class ApiRoutes
    {
        public static class ConfirmEmail
        {
            public const string Base = BaseApi + "/confirm-email";
            public const string Get = Base;
            public const string Resend = Base + "/resend";
        }
    }
}
