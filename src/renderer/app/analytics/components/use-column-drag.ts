import { useState } from 'react'
import type { PointerEvent } from 'react'
import type { ColumnId } from '@/analytics/table-preferences'

type Drag = {
  id: ColumnId
  offset: number
  /** The column that the dragged one lands before, or null for the end. */
  before: ColumnId | null
}

/** Drags a table header to a new place. `data-column` on each header names its column. */
export function useColumnDrag(onMove: (id: ColumnId, before: ColumnId | null) => void) {
  const [drag, setDrag] = useState<Drag | null>(null)

  function start(event: PointerEvent<HTMLElement>, id: ColumnId) {
    if (event.button) return

    const head = event.currentTarget
    const origin = event.clientX
    let last: Drag | null = null

    function move(next: globalThis.PointerEvent) {
      if (!last && Math.abs(next.clientX - origin) < 6) return

      const after = Array.from(
        head.parentElement?.querySelectorAll<HTMLElement>('[data-column]') ?? [],
      ).find((node) => {
        const box = node.getBoundingClientRect()

        return node !== head && next.clientX < box.left + box.width / 2
      })

      last = {
        id,
        offset: next.clientX - origin,
        before: (after?.dataset.column as ColumnId | undefined) ?? null,
      }

      setDrag(last)
    }

    function stop(next: globalThis.PointerEvent) {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      setDrag(null)

      if (!last || next.type === 'pointercancel') return

      // The click that ends a drag must not sort.
      const swallow = (click: MouseEvent) => click.stopPropagation()

      window.addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', swallow, true))
      onMove(id, last.before)
    }

    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }

  return {
    start,
    offsetOf: (id: ColumnId) => (drag?.id === id ? drag.offset : undefined),
    dropOf: (id: ColumnId, ids: ColumnId[]): 'before' | 'after' | undefined => {
      if (!drag) return undefined
      if (drag.before === id) return 'before'

      return drag.before === null && ids.at(-1) === id ? 'after' : undefined
    },
  }
}
