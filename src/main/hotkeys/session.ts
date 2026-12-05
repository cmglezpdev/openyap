import { holdCancelMs } from '@shared/hotkeys'
import type { HotkeyEvent } from '@shared/hotkeys'
import type { SessionId } from '@shared/session'

type Hold = { kind: 'idle' } | { kind: 'ignored' } | { kind: 'held'; id: SessionId; downAt: number }

// Turns hotkey events into recording commands. The toggle is a flip. The hold owns the recording it started and
// ignores one that was already running when it went down.
export function createHotkeySession(deps: {
  toggle(): void
  recording(): boolean
  start(): SessionId | null
  stop(id: SessionId): void
  cancel(id?: SessionId): void
}) {
  let hold: Hold = { kind: 'idle' }

  return {
    handle(event: HotkeyEvent & { action: 'toggle' | 'hold' | 'cancel' }): void {
      if (event.action === 'toggle') {
        if (event.phase === 'down') deps.toggle()

        return
      }

      if (event.action === 'cancel') {
        if (event.phase === 'down') {
          hold = { kind: 'idle' }
          deps.cancel()
        }

        return
      }

      const current = hold

      if (event.phase === 'down') {
        if (deps.recording()) {
          hold = { kind: 'ignored' }

          return
        }

        const id = deps.start()

        hold = id ? { kind: 'held', id, downAt: event.at } : { kind: 'idle' }

        return
      }

      hold = { kind: 'idle' }
      if (current.kind !== 'held') return
      if (event.phase === 'cancel' || event.at - current.downAt < holdCancelMs)
        deps.cancel(current.id)
      else deps.stop(current.id)
    },
  }
}
