using MediatR;

namespace Hafizun.Features.PlanManagement.PlanReviewTask.Distant.Create
{
	public sealed class WeeklyTasksJob
	{
		private readonly GenerateWeeklyTasksOrchestrator _generateWeeklyTasksOrchestrator;

		public WeeklyTasksJob(GenerateWeeklyTasksOrchestrator generateWeeklyTasksOrchestrator)
		{
			_generateWeeklyTasksOrchestrator = generateWeeklyTasksOrchestrator;
		}

		public async Task Execute()
		{
			await _generateWeeklyTasksOrchestrator.Execute();
		}
	}
}
