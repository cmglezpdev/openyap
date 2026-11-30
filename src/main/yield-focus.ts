export function createYieldFocus(deps: {
  background: boolean
  active(): boolean
  hide(): void
  show(): void
  onResign(listener: () => void): () => void
}): () => Promise<void> {
  return async () => {
    if (deps.background || !deps.active()) return
    const resigned = await new Promise<boolean>(resolve => {
      const off = deps.onResign(() => { clearTimeout(timer); off(); resolve(true) })
      const timer = setTimeout(() => { off(); resolve(false) }, 1000)
      deps.hide()
    })
    deps.show()
    if (!resigned) throw new Error('Could not return to the app you were using')
  }
}
