using System.ComponentModel;

namespace Hafizun.Common.Enums
{
	using System.ComponentModel;

	public enum ErrorCode
	{
		[Description("No error")]
		None = 0,

		[Description("Bad request")]
		BadRequest = 400,

		[Description("Unauthorized")]
		Unauthorized = 401,

		[Description("Forbidden")]
		Forbidden = 403,

		[Description("Resource not found")]
		NotFound = 404,

		[Description("Request timeout")]
		Timeout = 408,

		[Description("Conflict")]
		Conflict = 409,

		[Description("Validation failed")]
		UnprocessableEntity = 422,

		[Description("Internal server error")]
		InternalServerError = 500,

		[Description("Service unavailable")]
		ServiceUnavailable = 503,

		[Description("Too many requests")]
		TooManyRequests = 429,

	}
}
