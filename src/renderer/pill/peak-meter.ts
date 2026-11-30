import { peakLevel } from './audio-level'

declare class AudioWorkletProcessor {
  readonly port: MessagePort
}
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void

class PeakMeter extends AudioWorkletProcessor {
  private peak = -1

  process(inputs: Float32Array[][]): boolean {
    const previous = this.peak

    for (const channels of inputs)
      for (const samples of channels) this.peak = Math.max(this.peak, peakLevel(samples))
    if (this.peak > previous) this.port.postMessage(this.peak)

    return true
  }
}

registerProcessor('openyap-peak', PeakMeter)
