export const silenceThreshold = 0.0001

export function peakLevel(samples: Float32Array): number {
  let peak = 0

  for (const sample of samples) peak = Math.max(peak, Math.abs(sample))

  return peak
}

export const hasAudibleSignal = (peak: number): boolean => peak >= silenceThreshold
