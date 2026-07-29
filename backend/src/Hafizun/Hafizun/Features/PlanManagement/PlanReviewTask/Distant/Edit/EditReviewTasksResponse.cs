namespace Hafizun.Features.PlanManagement.PlanReviewTask.Distant.Edit
{
    public class EditReviewTasksResponse
    {
        public int DeletedTaskCount { get; init; }

        public int CreatedTaskCount { get; init; }

        public List<Guid> CreatedTaskIds { get; init; } = new();
    }
}