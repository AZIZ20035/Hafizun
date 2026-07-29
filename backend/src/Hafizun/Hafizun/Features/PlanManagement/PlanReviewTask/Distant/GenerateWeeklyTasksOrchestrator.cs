using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Hafizun.Domain.Enums;
using Hafizun.Features.PlanManagement.PlanReviewTask.Distant.Create;
using Hafizun.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Hafizun.Features.PlanManagement.PlanReviewTask.Distant
{
	public class GenerateWeeklyTasksOrchestrator
	{
		private readonly AppDbContext _context;
		private readonly IMediator _mediator;

		public GenerateWeeklyTasksOrchestrator(AppDbContext context, IMediator mediator)
		{
			_context = context;
			_mediator = mediator;
		}

		public async Task<RequestResult<int>> Execute()
		{
			DateTime tomorrow = DateTime.UtcNow.AddDays(1);
			const int batchSize = 100;
			int totalProcessed = 0;

			var plans = await _context.Plans
				.Where(x => !x.IsDeleted && x.NextGenerationDate < tomorrow &&
				x.Status == PlanStatus.Active && x.User.EmailConfirmed)
				.Take(batchSize)
				.ToListAsync();

			while (plans.Count != 0)
			{
				using var transaction = await _context.Database.BeginTransactionAsync();
				try
				{
					foreach (var plan in plans)
					{
						var reviewTaskIds = await _mediator.Send(new CreateReviewTaskCommand
						{
							PlanId = plan.Id,
							ResolvedReviewPages = plan.ReviewPageNumbers
						});

						plan.NextGenerationDate = DateTime.UtcNow.AddDays(7);
					}

					totalProcessed += await _context.SaveChangesAsync();
					await transaction.CommitAsync();
				}
				catch
				{
					await transaction.RollbackAsync();
					return RequestResult<int>.Failure(default, "Failed to generate weekly tasks.", ErrorCode.InternalServerError);
				}

				plans = await _context.Plans
					.Where(x => x.NextGenerationDate < tomorrow && x.Status == PlanStatus.Active && x.User.EmailConfirmed)
					.Take(batchSize)
					.ToListAsync();
			}

			return RequestResult<int>.Success(totalProcessed, "Weekly tasks generated successfully.");
		}


	}
}
