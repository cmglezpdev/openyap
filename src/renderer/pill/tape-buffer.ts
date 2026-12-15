export const tapeRate = 30
export const tapeSeconds = 3

export function createTapeBuffer(rate = tapeRate, seconds = tapeSeconds) {
  const levels = new Float32Array(rate * seconds)
  const interval = 1000 / rate
  let head = 0
  let sampledAt: number | null = null

  return {
    sample(level: number, at: number): boolean {
      const count = sampledAt === null ? 1 : Math.floor((at - sampledAt) / interval)

      if (count <= 0) return false

      sampledAt = sampledAt === null ? at : sampledAt + count * interval

      for (let index = 0; index < Math.min(count, levels.length); index++) {
        levels[head] = Math.max(0, Math.min(1, level))
        head = (head + 1) % levels.length
      }

      return true
    },
    read(): readonly number[] {
      return Array.from(
        { length: levels.length },
        (_, index) => levels[(head + index) % levels.length] ?? 0,
      )
    },
  }
}
