export const pillReloadTimeouts = {
  /** The pause before a crashed pill loads again. Each crash in a row doubles it. */
  firstMs: 500,
  /** The longest pause, so a page that always crashes starts a new renderer at most this often. */
  maxMs: 30_000,
  /** A crash this long after the previous one starts the pauses again from the first. */
  stableMs: 60_000,
} as const

/** Loads the pill again after its page crashes, waiting longer after each crash in a row. */
export function createPillReloader(load: () => void) {
  let crashes = 0
  let lastCrash = -Infinity
  let timer: ReturnType<typeof setTimeout> | null = null

  return {
    crashed(): void {
      const now = Date.now()

      if (now - lastCrash > pillReloadTimeouts.stableMs) crashes = 0

      lastCrash = now

      const delay = Math.min(pillReloadTimeouts.firstMs * 2 ** crashes, pillReloadTimeouts.maxMs)

      crashes++

      if (timer) clearTimeout(timer)

      timer = setTimeout(() => {
        timer = null
        load()
      }, delay)
    },
    dispose(): void {
      if (timer) clearTimeout(timer)

      timer = null
    },
  }
}
