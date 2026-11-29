export function createYieldFocus(deps: {
  background: boolean
  hasFocusedWindow(): boolean
  hide(): void
  show(): void
  onBlur(listener: () => void): () => void
}): () => Promise<void> {
  return async () => {
    if (deps.background || !deps.hasFocusedWindow()) return
    await new Promise<void>(resolve => {
      let timer: ReturnType<typeof setTimeout> | undefined
      const off = deps.onBlur(() => { clearTimeout(timer); off(); resolve() })
      timer = setTimeout(() => { off(); resolve() }, 1000)
      deps.hide()
    })
    deps.show()
  }
}
