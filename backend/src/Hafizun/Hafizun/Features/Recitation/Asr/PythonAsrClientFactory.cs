using Hafizun.Common.Options;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Hafizun.Features.Recitation.Asr
{
	public sealed class PythonAsrClientFactory : IPythonAsrClientFactory
	{
		private readonly IOptions<RecitationAsrOptions> _options;
		private readonly ILoggerFactory _loggerFactory;

		public PythonAsrClientFactory(
			IOptions<RecitationAsrOptions> options,
			ILoggerFactory loggerFactory)
		{
			_options = options;
			_loggerFactory = loggerFactory;
		}

		public IPythonAsrClient Create() =>
			new PythonAsrClient(_options, _loggerFactory.CreateLogger<PythonAsrClient>());
	}
}
