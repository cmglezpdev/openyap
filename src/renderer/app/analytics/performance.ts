export function measureComputation<T>(compute: () => T): T {
  const start = performance.now()
  const result = compute()

  performance.clearMeasures('openyap:analytics:compute')
  performance.measure('openyap:analytics:compute', { start, end: performance.now() })
  performance.mark('openyap:analytics:computed')

  return result
}
