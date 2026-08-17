namespace Hafizun.Common.Constants.Routes
{
    public static partial class ApiRoutes
    {
        public static class Plans
        {
            public const string Base   = BaseApi + "/plans";
            public const string Create = Base;
            public const string GetAll = Base;
            public const string GetById = Base + "/{id:guid}";
            public const string GetReviewTasksById = Base + "/{id:guid}/review-tasks";
            public const string GetReviewTaskMistakes = Base + "/review-tasks/{taskId:guid}/mistakes";
            public const string Edit = Base + "/{id:guid}";
            public const string Delete = Base + "/{id:guid}";
            public const string GetReflectionReport = Base + "/{planId:guid}/reflection-report";
            public const string GetTaskResult = Base + "/tasks/{taskId:guid}/result";
        }
    }
}
