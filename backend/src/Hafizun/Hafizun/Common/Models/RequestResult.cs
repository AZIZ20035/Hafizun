using Hafizun.Common.Enums;

namespace Hafizun.Common.Models
{
	public record RequestResult<T>(T Data, bool IsSuccess, string message, ErrorCode ErrorCode)
	{
		public static RequestResult<T> Success(T data, string message)
		{
			return new RequestResult<T>(data, true, message, ErrorCode.None);
		}

		public static RequestResult<T> Failure(T data, string message, ErrorCode ErrorCode)
		{
			return new RequestResult<T>(data, false, message, ErrorCode);
		}
	}
}
