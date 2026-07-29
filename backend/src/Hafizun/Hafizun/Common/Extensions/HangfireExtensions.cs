using Hafizun.Features.PlanManagement.PlanReviewTask.Distant;
using Hafizun.Features.PlanManagement.PlanReviewTask.Distant.Create;
using Hangfire;

namespace Hafizun.Common.Extensions
{
	public static class HangfireExtensions
	{
		public static IApplicationBuilder RegisterHangfireJobs(this IApplicationBuilder app)
		{
			try
			{
				var egyptTimeZone = TimeZoneInfo.FindSystemTimeZoneById("Egypt Standard Time");

				RecurringJob.AddOrUpdate<WeeklyTasksJob>(
					"Generate Weekly Tasks",
					job => job.Execute(),
					Cron.Daily(0, 0),
					new RecurringJobOptions
					{
						TimeZone = egyptTimeZone
					});

				return app;
			}
			catch (Exception ex)
			{
				throw new Exception("Error registering Hangfire jobs", ex);
			}
		}
	}
}
