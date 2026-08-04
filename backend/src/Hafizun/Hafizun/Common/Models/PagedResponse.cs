namespace Hafizun.Common.Models
{
	/// <summary>
	/// Generic paged response envelope.
	/// </summary>
	public class PagedResponse<T>
	{
		public List<T> Items { get; init; } = new();

		public int PageNumber { get; init; }

		public int PageSize { get; init; }

		public int TotalCount { get; init; }

		public int TotalPages { get; init; }
	}
}