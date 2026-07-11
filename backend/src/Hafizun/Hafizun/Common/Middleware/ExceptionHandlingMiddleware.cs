using Microsoft.AspNetCore.Mvc;
using System.ComponentModel.DataAnnotations;

namespace CarRentalApp.Api.Common.Middleware;

public class ExceptionHandlingMiddleware
{
	private readonly RequestDelegate _next;
	private readonly ILogger<ExceptionHandlingMiddleware> _logger;

	public ExceptionHandlingMiddleware(RequestDelegate next, ILogger<ExceptionHandlingMiddleware> logger)
	{
		_next = next;
		_logger = logger;
	}

	public async Task Invoke(HttpContext context)
	{
		try
		{
			await _next(context);
		}
		catch (Exception ex)
		{
			_logger.LogError(ex, "Unhandled exception");
			await WriteProblemAsync(context, StatusCodes.Status500InternalServerError, "Server Error", "An unexpected error occurred.");
		}
	}

	private static Task WriteProblemAsync(HttpContext context, int statusCode, string title, string detail)
	{
		context.Response.StatusCode = statusCode;
		context.Response.ContentType = "application/problem+json";
		return context.Response.WriteAsJsonAsync(new ProblemDetails
		{
			Status = statusCode,
			Title = title,
			Detail = detail,
			Instance = context.Request.Path,
		});
	}
}
