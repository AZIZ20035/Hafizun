using Hafizun.Common.Options;
using Microsoft.Extensions.Options;

namespace Hafizun.Features.Recitation.Asr
{
	public sealed class PythonAsrClientFactory : IPythonAsrClientFactory
	{
		private readonly IOptions<RecitationAsrOptions> _options;

		public PythonAsrClientFactory(IOptions<RecitationAsrOptions> options)
		{
			_options = options;
		}

		public IPythonAsrClient Create() => new PythonAsrClient(_options);
	}
}
