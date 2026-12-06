import type { CSSProperties } from 'react'

export function SelectionBox({ style }: { style: CSSProperties }) {
  return (
    <div
      data-slot="selection-box"
      aria-hidden="true"
      className="pointer-events-none absolute z-10 border border-primary/60 bg-primary/12"
      style={style}
    />
  )
}
