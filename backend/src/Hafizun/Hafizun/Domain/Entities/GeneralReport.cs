namespace Hafizun.Domain.Entities
{
	public class GeneralReport : Report
	{
		public DateTime ExpireAt { get; set; }

		/// <summary>
		/// Strengths identified from the AI weekly report analysis.
		/// Stored separately because the base <see cref="Report"/> entity has no equivalent field.
		/// </summary>
		public string? Strengths { get; set; }
	}
}
