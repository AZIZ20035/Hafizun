/**
 * PCM Chunk AudioWorklet Processor
 *
 * Accumulates mono Float32 samples (~20 ms at the AudioContext rate).
 * Main thread resamples to 16 kHz if needed, then SignalR send(float samples).
 */
class PcmChunkProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();

    // Default ~20 ms at 16 kHz; caller overrides for actual context rate
    const chunkSize =
      (options.processorOptions && options.processorOptions.chunkSize) || 320;

    this._chunkSize = chunkSize;
    this._buffer = new Float32Array(chunkSize);
    this._writeIndex = 0;
    this._active = true;

    this.port.onmessage = (event) => {
      if (event.data === 'stop') {
        this._active = false;
      }
    };
  }

  process(inputs) {
    if (!this._active) {
      return false;
    }

    const input = inputs[0];
    if (!input || !input[0]) {
      return true;
    }

    const channelData = input[0];
    let readIndex = 0;

    while (readIndex < channelData.length) {
      const remaining = this._chunkSize - this._writeIndex;
      const available = channelData.length - readIndex;
      const toCopy = Math.min(remaining, available);

      this._buffer.set(
        channelData.subarray(readIndex, readIndex + toCopy),
        this._writeIndex,
      );

      this._writeIndex += toCopy;
      readIndex += toCopy;

      if (this._writeIndex >= this._chunkSize) {
        const chunk = this._buffer.slice(0);
        this.port.postMessage(chunk, [chunk.buffer]);
        this._writeIndex = 0;
      }
    }

    return true;
  }
}

registerProcessor('pcm-chunk-processor', PcmChunkProcessor);
