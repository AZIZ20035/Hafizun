/**
 * PCM Chunk AudioWorklet Processor
 *
 * Accumulates incoming 128-sample render quanta into a buffer.
 * When the buffer reaches the target size (~200ms worth of samples),
 * posts the Float32 samples to the main thread and resets.
 *
 * Expected sample rate: 16 000 Hz
 * Target chunk duration: ~200ms → 3200 samples
 *
 * Output format: Float32Array (PCM Float32 Little Endian when
 * transferred as Uint8Array on the main-thread side).
 */
class PcmChunkProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();

    // Allow override via processorOptions, default 3200 (~200ms at 16kHz)
    const chunkSize =
      (options.processorOptions && options.processorOptions.chunkSize) || 3200;

    this._chunkSize = chunkSize;
    this._buffer = new Float32Array(chunkSize);
    this._writeIndex = 0;
    this._active = true;

    // Listen for stop signal from main thread
    this.port.onmessage = (event) => {
      if (event.data === 'stop') {
        this._active = false;
      }
    };
  }

  process(inputs) {
    if (!this._active) {
      return false; // Signal the worklet to stop
    }

    const input = inputs[0];
    if (!input || !input[0]) {
      return true; // No input data yet, keep alive
    }

    const channelData = input[0]; // Mono channel 0
    let readIndex = 0;

    while (readIndex < channelData.length) {
      const remaining = this._chunkSize - this._writeIndex;
      const available = channelData.length - readIndex;
      const toCopy = Math.min(remaining, available);

      // Copy samples into accumulation buffer
      this._buffer.set(
        channelData.subarray(readIndex, readIndex + toCopy),
        this._writeIndex
      );

      this._writeIndex += toCopy;
      readIndex += toCopy;

      // Buffer full — send chunk to main thread
      if (this._writeIndex >= this._chunkSize) {
        // Transfer a copy so the internal buffer can be reused
        const chunk = this._buffer.slice(0);
        this.port.postMessage(chunk, [chunk.buffer]);
        this._writeIndex = 0;
      }
    }

    return true;
  }
}

registerProcessor('pcm-chunk-processor', PcmChunkProcessor);
