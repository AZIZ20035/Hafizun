using Hafizun.Features.PlanManagement.PlanMemorizationSession.ExpiryJob;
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

				// Existing weekly review-task generation job (runs daily at midnight Egypt time)
				RecurringJob.AddOrUpdate<WeeklyTasksJob>(
					"Generate Weekly Tasks",
					job => job.Execute(),
					Cron.Daily(0, 0),
					new RecurringJobOptions
					{
						TimeZone = egyptTimeZone
					});

				// Daily memorization session expiry job (runs daily at midnight Egypt time,
				// after the weekly tasks job — processes expired Available sessions,
				// decrements absence balance, reschedules or closes the plan).
				RecurringJob.AddOrUpdate<ProcessExpiredMemorizationSessionsJob>(
					"Process Expired Memorization Sessions",
					job => job.Execute(),
					Cron.Daily(0, 5), // 00:05 Egypt time — runs 5 minutes after WeeklyTasksJob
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
