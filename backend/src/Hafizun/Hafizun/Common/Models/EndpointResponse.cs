using Hafizun.Common.Enums;

namespace Hafizun.Common.Models
{
	public record EndpointResponse<T>(T Data,bool IsSuccess,string message,ErrorCode ErrorCode)
	{
		public static EndpointResponse<T> Success(T data, string message)
		{
			return new EndpointResponse<T>(data, true, message, ErrorCode.None);
		}

		public static EndpointResponse<T> Failure(T data, string message, ErrorCode ErrorCode)
		{
			return new EndpointResponse<T>(data, false, message, ErrorCode);
		}
	}
}
